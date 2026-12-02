#include "Gameplay/KomutaMissionDirector.h"
#include "Gameplay/KomutaSpawnPoint.h"
#include "Gameplay/KomutaGameState.h"
#include "Gameplay/KomutaCoopGameMode.h"
#include "Gameplay/KomutaReinforcementHelicopter.h"
#include "Gameplay/KomutaArmoredVehicle.h"
#include "Characters/KomutaSoldier.h"
#include "Characters/KomutaAIController.h"
#include "Core/KomutaTypes.h"
#include "Komuta.h"
#include "EngineUtils.h"
#include "Engine/World.h"
#include "GameFramework/PlayerStart.h"
#include "NavigationSystem.h"
#include "TimerManager.h"

AKomutaMissionDirector::AKomutaMissionDirector()
{
	PrimaryActorTick.bCanEverTick = true;
	PrimaryActorTick.TickInterval = 0.5f;
	bReplicates = false;
	SetHidden(true);
	EnemySoldierClass = AKomutaSoldier::StaticClass();
	AllySoldierClass = AKomutaSoldier::StaticClass();
	HelicopterClass = AKomutaReinforcementHelicopter::StaticClass();
}

void AKomutaMissionDirector::StartMission(const FKomutaMissionInfo& InMission)
{
	if (!HasAuthority() || bStarted)
	{
		return;
	}
	bStarted = true;
	Mission = InMission;
	GatherSpawnPoints();

	// Seamless travel sonrası istemcilerin yüklenmesi için kısa bekleme, sonra sahne kurulur.
	GetWorldTimerManager().SetTimer(BeginTimer, this, &ThisClass::BeginSpawning, 3.f, false);
	OnMissionStarted(Mission);
}

void AKomutaMissionDirector::GatherSpawnPoints()
{
	SpawnPoints.Reset();
	for (TActorIterator<AKomutaSpawnPoint> It(GetWorld()); It; ++It)
	{
		if (It->IsActiveFor(Mission.Index))
		{
			SpawnPoints.Add(*It);
		}
	}

	// Toplanma noktası: AllyAssault işaretleri veya ilk PlayerStart.
	AllyStagingLocation = GetActorLocation();
	bool bHasStaging = false;
	for (const AKomutaSpawnPoint* P : SpawnPoints)
	{
		if (P->Role == EKomutaSpawnRole::AllyAssault)
		{
			AllyStagingLocation = P->GetActorLocation();
			bHasStaging = true;
			break;
		}
	}
	if (!bHasStaging)
	{
		for (TActorIterator<APlayerStart> It(GetWorld()); It; ++It)
		{
			AllyStagingLocation = It->GetActorLocation();
			break;
		}
	}

	// Hedef: Objective işareti > bina içi düşman noktalarının merkezi > toplanma noktasının 6000 ilerisi.
	FVector Sum = FVector::ZeroVector;
	int32 InteriorCount = 0;
	bool bHasObjective = false;
	for (const AKomutaSpawnPoint* P : SpawnPoints)
	{
		if (P->Role == EKomutaSpawnRole::Objective)
		{
			ObjectiveLocation = P->GetActorLocation();
			bHasObjective = true;
			break;
		}
		if (P->Role == EKomutaSpawnRole::EnemyInterior)
		{
			Sum += P->GetActorLocation();
			++InteriorCount;
		}
	}
	if (!bHasObjective)
	{
		FVector Fallback;
		ObjectiveLocation = InteriorCount > 0 ? Sum / InteriorCount
			: (RandomNavPoint(AllyStagingLocation + FVector(6000.f, 0.f, 0.f), 3000.f, Fallback) ? Fallback : AllyStagingLocation + FVector(6000.f, 0.f, 0.f));
	}
	UE_LOG(LogKomuta, Log, TEXT("Director: %d spawn noktasi, hedef %s"), SpawnPoints.Num(), *ObjectiveLocation.ToString());
}

int32 AKomutaMissionDirector::CountPlayers() const
{
	const AGameStateBase* GS = GetWorld()->GetGameState();
	return GS ? FMath::Max(1, GS->PlayerArray.Num()) : 1;
}

void AKomutaMissionDirector::BeginSpawning()
{
	const int32 Players = CountPlayers();
	const float Scale = 1.f + EnemiesPerExtraPlayer * (Players - 1);
	EnemyReserve = FMath::RoundToInt(Mission.EnemyCount * Scale);
	InteriorReserve = FMath::RoundToInt(EnemyReserve * FMath::Clamp(Mission.InteriorEnemyRatio, 0.f, 1.f));

	UE_LOG(LogKomuta, Log, TEXT("Gorev %d basliyor: %d oyuncu, %d dusman (%d bina ici), %d elit, %d dost, %d helikopter dalgasi"),
		Mission.Index, Players, EnemyReserve, InteriorReserve, Mission.EliteEnemyCount, Mission.AllyAssaultCount, Mission.HeliWaves);

	SpawnInitialEnemies();
	SpawnAllyAssault();
	SpawnArmor();

	if (Mission.HeliWaves > 0)
	{
		GetWorldTimerManager().SetTimer(HeliTimer, this, &ThisClass::LaunchHeliWave, FMath::Max(1.f, Mission.FirstHeliDelay), false);
	}
	UpdateGameState();
}

bool AKomutaMissionDirector::RandomNavPoint(const FVector& Origin, float Radius, FVector& OutLocation) const
{
	if (const UNavigationSystemV1* Nav = FNavigationSystem::GetCurrent<UNavigationSystemV1>(GetWorld()))
	{
		FNavLocation Loc;
		if (Nav->GetRandomReachablePointInRadius(Origin, Radius, Loc) || Nav->GetRandomPointInNavigableRadius(Origin, Radius, Loc))
		{
			OutLocation = Loc.Location;
			return true;
		}
	}
	return false;
}

bool AKomutaMissionDirector::PickTransform(EKomutaSpawnRole Role, FTransform& OutTransform)
{
	TArray<AKomutaSpawnPoint*> Matching;
	for (AKomutaSpawnPoint* P : SpawnPoints)
	{
		if (P && P->Role == Role)
		{
			Matching.Add(P);
		}
	}

	if (Matching.Num() > 0)
	{
		int32& Cursor = RoundRobin.FindOrAdd(Role);
		const AKomutaSpawnPoint* P = Matching[Cursor++ % Matching.Num()];
		FVector Loc = P->GetActorLocation();
		if (Role != EKomutaSpawnRole::HeliEntry && P->ScatterRadius > 0.f)
		{
			FVector Scattered;
			Loc = RandomNavPoint(Loc, P->ScatterRadius, Scattered) ? Scattered : Loc + FVector(FMath::RandPointInCircle(P->ScatterRadius), 0.f);
		}
		OutTransform = FTransform(P->GetActorRotation(), Loc);
		return true;
	}

	// Spawn noktası yerleştirilmemişse makul bir yer seç.
	FVector Loc;
	const FVector ToObjective = (ObjectiveLocation - AllyStagingLocation).GetSafeNormal2D();
	const FRotator FacingObjective = ToObjective.IsNearlyZero() ? FRotator::ZeroRotator : ToObjective.Rotation();
	switch (Role)
	{
	case EKomutaSpawnRole::EnemyInterior:
	case EKomutaSpawnRole::Objective:
		if (!RandomNavPoint(ObjectiveLocation, 1500.f, Loc)) return false;
		OutTransform = FTransform(FacingObjective + FRotator(0.f, 180.f, 0.f), Loc);
		return true;
	case EKomutaSpawnRole::EnemyExterior:
		if (!RandomNavPoint(ObjectiveLocation, FallbackRadius * 0.6f, Loc)) return false;
		OutTransform = FTransform(FacingObjective + FRotator(0.f, 180.f, 0.f), Loc);
		return true;
	case EKomutaSpawnRole::AllyAssault:
	case EKomutaSpawnRole::VehicleSpawn:
		if (!RandomNavPoint(AllyStagingLocation, 1200.f, Loc)) Loc = AllyStagingLocation;
		OutTransform = FTransform(FacingObjective, Loc);
		return true;
	case EKomutaSpawnRole::HeliLandingZone:
		if (!RandomNavPoint(FMath::Lerp(AllyStagingLocation, ObjectiveLocation, 0.6f), 800.f, Loc)) Loc = FMath::Lerp(AllyStagingLocation, ObjectiveLocation, 0.6f);
		OutTransform = FTransform(FacingObjective, Loc);
		return true;
	case EKomutaSpawnRole::HeliEntry:
		Loc = AllyStagingLocation - ToObjective * HeliEntryDistance + FVector(0.f, 0.f, HeliEntryAltitude);
		OutTransform = FTransform(FacingObjective, Loc);
		return true;
	}
	return false;
}

AKomutaSoldier* AKomutaMissionDirector::SpawnSoldier(TSubclassOf<AKomutaSoldier> Class, const FTransform& Transform, uint8 Team)
{
	if (!Class)
	{
		return nullptr;
	}
	FTransform SpawnXf = Transform;
	SpawnXf.AddToTranslation(FVector(0.f, 0.f, 95.f)); // kapsül yarı yüksekliği
	AKomutaSoldier* Soldier = GetWorld()->SpawnActorDeferred<AKomutaSoldier>(Class, SpawnXf, nullptr, nullptr,
		ESpawnActorCollisionHandlingMethod::AdjustIfPossibleButAlwaysSpawn);
	if (!Soldier)
	{
		return nullptr;
	}
	Soldier->TeamId = Team; // Controller'a sahip olmadan önce takım atanır (AI algısı için)
	Soldier->FinishSpawning(SpawnXf);
	return Soldier;
}

void AKomutaMissionDirector::SpawnEnemy(bool bInterior, bool bElite)
{
	FTransform Xf;
	if (!PickTransform(bInterior ? EKomutaSpawnRole::EnemyInterior : EKomutaSpawnRole::EnemyExterior, Xf)
		&& !PickTransform(bInterior ? EKomutaSpawnRole::EnemyExterior : EKomutaSpawnRole::EnemyInterior, Xf))
	{
		return;
	}
	TSubclassOf<AKomutaSoldier> Class = (bElite && EliteEnemyClass) ? EliteEnemyClass : EnemySoldierClass;
	AKomutaSoldier* Enemy = SpawnSoldier(Class, Xf, KomutaTeams::Enemy);
	if (!Enemy)
	{
		return;
	}
	if (bElite && !EliteEnemyClass)
	{
		Enemy->ScaleHealth(EliteHealthMultiplier);
	}
	if (AKomutaAIController* AI = Cast<AKomutaAIController>(Enemy->GetController()))
	{
		// Bina içindekiler mevzilerini tutar; dışarıdakiler saldırganlara karşı ilerler.
		AI->SetHoldPosition(bInterior || bElite);
	}
	++EnemiesAlive;
}

void AKomutaMissionDirector::SpawnInitialEnemies()
{
	for (int32 i = 0; i < Mission.EliteEnemyCount; ++i)
	{
		SpawnEnemy(true, true);
	}
	const int32 Initial = FMath::Min(EnemyReserve, MaxSimultaneousEnemies - EnemiesAlive);
	const int32 Interior = FMath::Min(InteriorReserve, FMath::RoundToInt(Initial * Mission.InteriorEnemyRatio));
	for (int32 i = 0; i < Initial; ++i)
	{
		const bool bInterior = i < Interior;
		SpawnEnemy(bInterior, false);
		--EnemyReserve;
		if (bInterior)
		{
			--InteriorReserve;
		}
	}
}

void AKomutaMissionDirector::SpawnAllyAssault()
{
	const int32 Count = FMath::Min(Mission.AllyAssaultCount, MaxSimultaneousAllies);
	for (int32 i = 0; i < Count; ++i)
	{
		FTransform Xf;
		if (!PickTransform(EKomutaSpawnRole::AllyAssault, Xf))
		{
			break;
		}
		if (AKomutaSoldier* Ally = SpawnSoldier(AllySoldierClass, Xf, KomutaTeams::Player))
		{
			if (AKomutaAIController* AI = Cast<AKomutaAIController>(Ally->GetController()))
			{
				AI->SetAssaultGoal(ObjectiveLocation);
			}
			++AlliesAlive;
		}
	}
}

AKomutaSoldier* AKomutaMissionDirector::SpawnReinforcement(const FTransform& Transform)
{
	TSubclassOf<AKomutaSoldier> Class = HeliTrooperClass ? HeliTrooperClass : AllySoldierClass;
	AKomutaSoldier* Trooper = GetWorld()->SpawnActorDeferred<AKomutaSoldier>(Class, Transform, nullptr, nullptr,
		ESpawnActorCollisionHandlingMethod::AlwaysSpawn);
	if (!Trooper)
	{
		return nullptr;
	}
	Trooper->TeamId = KomutaTeams::Player;
	Trooper->FinishSpawning(Transform);
	Trooper->StartFastRope();
	if (AKomutaAIController* AI = Cast<AKomutaAIController>(Trooper->GetController()))
	{
		AI->SetAssaultGoal(ObjectiveLocation);
	}
	++AlliesAlive;
	UpdateGameState();
	return Trooper;
}

void AKomutaMissionDirector::SpawnArmor()
{
	for (const FName& Key : Mission.ArmorUnits)
	{
		const TSubclassOf<AActor> Class = ArmorClasses.FindRef(Key);
		if (!Class)
		{
			UE_LOG(LogKomuta, Warning, TEXT("Zirhli birlik sinifi atanmamis: %s (BP_MissionDirector > ArmorClasses)"), *Key.ToString());
			continue;
		}
		FTransform Xf;
		if (!PickTransform(EKomutaSpawnRole::VehicleSpawn, Xf))
		{
			continue;
		}
		FActorSpawnParameters Params;
		Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AdjustIfPossibleButAlwaysSpawn;
		AActor* Vehicle = GetWorld()->SpawnActor<AActor>(Class, Xf, Params);
		if (AKomutaArmoredVehicle* Armor = Cast<AKomutaArmoredVehicle>(Vehicle))
		{
			Armor->SetAdvanceGoal(ObjectiveLocation);
		}
	}
}

void AKomutaMissionDirector::LaunchHeliWave()
{
	if (HeliWavesLaunched >= Mission.HeliWaves || !HelicopterClass)
	{
		return;
	}
	++HeliWavesLaunched;

	FTransform Entry, LandingZone;
	PickTransform(EKomutaSpawnRole::HeliEntry, Entry);
	PickTransform(EKomutaSpawnRole::HeliLandingZone, LandingZone);

	FActorSpawnParameters Params;
	Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
	const FRotator Facing = (LandingZone.GetLocation() - Entry.GetLocation()).GetSafeNormal2D().Rotation();
	if (AKomutaReinforcementHelicopter* Heli = GetWorld()->SpawnActor<AKomutaReinforcementHelicopter>(HelicopterClass, Entry.GetLocation(), Facing, Params))
	{
		Heli->BeginReinforcement(this, LandingZone.GetLocation(), Mission.SoldiersPerHeli);
	}
	UE_LOG(LogKomuta, Log, TEXT("Helikopter takviyesi %d/%d yolda (%d asker)"), HeliWavesLaunched, Mission.HeliWaves, Mission.SoldiersPerHeli);
	OnHeliWaveLaunched(HeliWavesLaunched);

	if (HeliWavesLaunched < Mission.HeliWaves)
	{
		GetWorldTimerManager().SetTimer(HeliTimer, this, &ThisClass::LaunchHeliWave, FMath::Max(10.f, Mission.HeliWaveInterval), false);
	}
	UpdateGameState();
}

void AKomutaMissionDirector::NotifySoldierKilled(AKomutaSoldier* Victim, AController* Killer)
{
	if (!Victim || !bStarted)
	{
		return;
	}
	if (Victim->TeamId == KomutaTeams::Enemy)
	{
		--EnemiesAlive;
		// Ölenin yerine içeriden / arka hattan yeni düşman çıkar.
		if (EnemyReserve > 0 && EnemiesAlive < MaxSimultaneousEnemies)
		{
			const bool bInterior = InteriorReserve > 0;
			SpawnEnemy(bInterior, false);
			--EnemyReserve;
			if (bInterior)
			{
				--InteriorReserve;
			}
		}
	}
	else if (!Victim->IsPlayerControlled())
	{
		AlliesAlive = FMath::Max(0, AlliesAlive - 1);
	}
	UpdateGameState();
	CheckCompletion();
}

void AKomutaMissionDirector::CheckCompletion()
{
	if (EnemiesAlive <= 0 && EnemyReserve <= 0 && GetWorldTimerManager().IsTimerActive(BeginTimer) == false)
	{
		if (AKomutaCoopGameMode* GM = GetWorld()->GetAuthGameMode<AKomutaCoopGameMode>())
		{
			GM->CompleteMission();
		}
	}
}

void AKomutaMissionDirector::UpdateGameState()
{
	if (AKomutaGameState* GS = GetWorld()->GetGameState<AKomutaGameState>())
	{
		GS->EnemiesRemaining = FMath::Max(0, EnemiesAlive + EnemyReserve);
		GS->AlliesAlive = AlliesAlive;
		GS->HeliWavesRemaining = FMath::Max(0, Mission.HeliWaves - HeliWavesLaunched);
		GS->NextHeliEta = GetWorldTimerManager().IsTimerActive(HeliTimer) ? GetWorldTimerManager().GetTimerRemaining(HeliTimer) : -1.f;
	}
}

void AKomutaMissionDirector::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (HasAuthority() && bStarted)
	{
		UpdateGameState();
	}
}
