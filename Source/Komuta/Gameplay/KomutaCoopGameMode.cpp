#include "Gameplay/KomutaCoopGameMode.h"
#include "Gameplay/KomutaGameState.h"
#include "Gameplay/KomutaPlayerController.h"
#include "Gameplay/KomutaMissionDirector.h"
#include "Characters/KomutaPlayerCharacter.h"
#include "Campaign/KomutaCampaignSubsystem.h"
#include "Multiplayer/KomutaSessionSubsystem.h"
#include "Komuta.h"
#include "EngineUtils.h"
#include "Engine/GameInstance.h"
#include "Engine/World.h"
#include "GameFramework/PlayerState.h"
#include "Kismet/GameplayStatics.h"
#include "TimerManager.h"

AKomutaCoopGameMode::AKomutaCoopGameMode()
{
	GameStateClass = AKomutaGameState::StaticClass();
	PlayerControllerClass = AKomutaPlayerController::StaticClass();
	DefaultPawnClass = AKomutaPlayerCharacter::StaticClass();
	DirectorClass = AKomutaMissionDirector::StaticClass();
	bUseSeamlessTravel = true;
}

void AKomutaCoopGameMode::InitGame(const FString& MapName, const FString& Options, FString& ErrorMessage)
{
	Super::InitGame(MapName, Options, ErrorMessage);

	const int32 Index = UGameplayStatics::GetIntOption(Options, TEXT("Mission"), DefaultMissionIndex);
	const UKomutaCampaignSubsystem* Campaign = GetGameInstance()->GetSubsystem<UKomutaCampaignSubsystem>();
	if (!Campaign || !Campaign->GetMission(Index, Mission))
	{
		UE_LOG(LogKomuta, Error, TEXT("Gorev %d bulunamadi, varsayilan degerler kullaniliyor."), Index);
		Mission.Index = Index;
		Mission.Title = TEXT("Tanimsiz Gorev");
	}
	UE_LOG(LogKomuta, Log, TEXT("Gorev %d: %s (%s)%s"), Mission.Index, *Mission.Title, *Mission.MapId.ToString(),
		Mission.bIsSpecial ? TEXT(" [OZEL OPERASYON]") : TEXT(""));
}

void AKomutaCoopGameMode::InitGameState()
{
	Super::InitGameState();
	if (AKomutaGameState* GS = GetGameState<AKomutaGameState>())
	{
		GS->MissionIndex = Mission.Index;
		GS->MissionTitle = Mission.Title;
		GS->bSpecialMission = Mission.bIsSpecial;
		GS->Phase = EKomutaMissionPhase::InProgress;
		if (const UKomutaSessionSubsystem* Sessions = GetGameInstance()->GetSubsystem<UKomutaSessionSubsystem>())
		{
			GS->RoomCode = Sessions->GetRoomCode();
		}
	}
}

void AKomutaCoopGameMode::StartPlay()
{
	Super::StartPlay();

	AKomutaMissionDirector* Director = nullptr;
	for (TActorIterator<AKomutaMissionDirector> It(GetWorld()); It; ++It)
	{
		Director = *It;
		break;
	}
	if (!Director && DirectorClass)
	{
		FActorSpawnParameters Params;
		Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
		Director = GetWorld()->SpawnActor<AKomutaMissionDirector>(DirectorClass, FTransform::Identity, Params);
	}
	if (Director)
	{
		Director->StartMission(Mission);
	}
}

void AKomutaCoopGameMode::NotifySoldierKilled(AKomutaSoldier* Victim, AController* Killer)
{
	if (bMissionOver || !Victim)
	{
		return;
	}
	if (AController* VictimController = Victim->GetController(); VictimController && VictimController->IsPlayerController())
	{
		if (!AnyPlayerAlive())
		{
			FailMission();
			return;
		}
		FTimerHandle Handle;
		GetWorldTimerManager().SetTimer(Handle,
			FTimerDelegate::CreateUObject(this, &ThisClass::TryRespawn, TWeakObjectPtr<AController>(VictimController)),
			RespawnDelay, false);
	}
	for (TActorIterator<AKomutaMissionDirector> It(GetWorld()); It; ++It)
	{
		It->NotifySoldierKilled(Victim, Killer);
	}
}

bool AKomutaCoopGameMode::AnyPlayerAlive() const
{
	for (FConstPlayerControllerIterator It = GetWorld()->GetPlayerControllerIterator(); It; ++It)
	{
		const AKomutaSoldier* Soldier = It->IsValid() ? Cast<AKomutaSoldier>((*It)->GetPawn()) : nullptr;
		if (Soldier && Soldier->IsAlive())
		{
			return true;
		}
	}
	return false;
}

void AKomutaCoopGameMode::TryRespawn(TWeakObjectPtr<AController> Controller)
{
	if (bMissionOver || !Controller.IsValid())
	{
		return;
	}
	if (APawn* Old = Controller->GetPawn())
	{
		Controller->UnPossess();
		Old->SetLifeSpan(20.f);
	}
	RestartPlayer(Controller.Get());
}

void AKomutaCoopGameMode::CompleteMission()
{
	if (bMissionOver)
	{
		return;
	}
	bMissionOver = true;
	if (AKomutaGameState* GS = GetGameState<AKomutaGameState>())
	{
		GS->Phase = EKomutaMissionPhase::Completed;
	}
	for (FConstPlayerControllerIterator It = GetWorld()->GetPlayerControllerIterator(); It; ++It)
	{
		if (AKomutaPlayerController* PC = Cast<AKomutaPlayerController>(It->Get()))
		{
			PC->ClientMissionCompleted(Mission.Index, Mission.bIsSpecial);
		}
	}
	GetWorldTimerManager().SetTimer(NextMissionTimer, this, &ThisClass::TravelToNextMission, NextMissionDelay, false);
}

void AKomutaCoopGameMode::FailMission()
{
	if (bMissionOver)
	{
		return;
	}
	bMissionOver = true;
	if (AKomutaGameState* GS = GetGameState<AKomutaGameState>())
	{
		GS->Phase = EKomutaMissionPhase::Failed;
	}
	for (FConstPlayerControllerIterator It = GetWorld()->GetPlayerControllerIterator(); It; ++It)
	{
		if (AKomutaPlayerController* PC = Cast<AKomutaPlayerController>(It->Get()))
		{
			PC->ClientMissionFailed(Mission.Index);
		}
	}
	// Aynı bölümü yeniden başlat.
	FTimerHandle Handle;
	GetWorldTimerManager().SetTimer(Handle, FTimerDelegate::CreateWeakLambda(this, [this]()
	{
		if (UKomutaSessionSubsystem* Sessions = GetGameInstance()->GetSubsystem<UKomutaSessionSubsystem>())
		{
			Sessions->StartMission(Mission.Index);
		}
	}), NextMissionDelay, false);
}

void AKomutaCoopGameMode::TravelToNextMission()
{
	UKomutaSessionSubsystem* Sessions = GetGameInstance()->GetSubsystem<UKomutaSessionSubsystem>();
	const UKomutaCampaignSubsystem* Campaign = GetGameInstance()->GetSubsystem<UKomutaCampaignSubsystem>();
	if (!Sessions || !Campaign)
	{
		return;
	}
	if (Mission.Index < Campaign->GetMissionCount())
	{
		Sessions->StartMission(Mission.Index + 1);
	}
	else if (Sessions->IsInRoom())
	{
		GetWorld()->ServerTravel(Sessions->LobbyMapPath + TEXT("?listen"), true); // Kampanya bitti: lobiye dön
	}
}
