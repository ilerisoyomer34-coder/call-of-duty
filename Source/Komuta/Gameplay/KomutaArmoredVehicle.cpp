#include "Gameplay/KomutaArmoredVehicle.h"
#include "Characters/KomutaSoldier.h"
#include "Core/KomutaTypes.h"
#include "Components/StaticMeshComponent.h"
#include "EngineUtils.h"
#include "Engine/World.h"
#include "Kismet/GameplayStatics.h"
#include "Net/UnrealNetwork.h"
#include "NiagaraFunctionLibrary.h"
#include "TimerManager.h"

AKomutaArmoredVehicle::AKomutaArmoredVehicle()
{
	PrimaryActorTick.bCanEverTick = true;
	bReplicates = true;
	SetReplicatingMovement(true);

	Hull = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Hull"));
	RootComponent = Hull;
	Hull->SetCollisionProfileName(TEXT("BlockAll"));

	Turret = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Turret"));
	Turret->SetupAttachment(Hull);
	Turret->SetRelativeLocation(FVector(0.f, 0.f, 180.f));

	Muzzle = CreateDefaultSubobject<USceneComponent>(TEXT("Muzzle"));
	Muzzle->SetupAttachment(Turret);
	Muzzle->SetRelativeLocation(FVector(450.f, 0.f, 40.f));
}

void AKomutaArmoredVehicle::GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const
{
	Super::GetLifetimeReplicatedProps(OutLifetimeProps);
	DOREPLIFETIME(AKomutaArmoredVehicle, CurrentTarget);
}

void AKomutaArmoredVehicle::BeginPlay()
{
	Super::BeginPlay();
	if (HasAuthority())
	{
		GetWorldTimerManager().SetTimer(ScanTimer, this, &ThisClass::ScanForTarget, 0.75f, true, FMath::FRand());
	}
}

void AKomutaArmoredVehicle::ScanForTarget()
{
	AActor* Best = nullptr;
	float BestDistSq = FMath::Square(Range);
	const FVector Eye = Muzzle->GetComponentLocation();
	FCollisionQueryParams Params(SCENE_QUERY_STAT(KomutaTankLOS), false, this);

	for (TActorIterator<AKomutaSoldier> It(GetWorld()); It; ++It)
	{
		AKomutaSoldier* Soldier = *It;
		if (!Soldier->IsAlive() || !KomutaTeams::AreHostile(this, Soldier))
		{
			continue;
		}
		const float DistSq = FVector::DistSquared(Eye, Soldier->GetActorLocation());
		if (DistSq >= BestDistSq)
		{
			continue;
		}
		FHitResult Hit;
		const bool bBlocked = GetWorld()->LineTraceSingleByChannel(Hit, Eye, Soldier->GetActorLocation(), ECC_Visibility, Params)
			&& Hit.GetActor() != Soldier;
		if (!bBlocked)
		{
			BestDistSq = DistSq;
			Best = Soldier;
		}
	}
	CurrentTarget = Best;
}

void AKomutaArmoredVehicle::DriveTowardsGoal(float DeltaSeconds)
{
	if (!bHasGoal)
	{
		return;
	}
	const FVector Loc = GetActorLocation();
	const FVector ToGoal = (AdvanceGoal - Loc) * FVector(1.f, 1.f, 0.f);
	if (ToGoal.Size() < StopDistance || (bStopToFire && IsValid(CurrentTarget)))
	{
		return;
	}
	const float DesiredYaw = ToGoal.Rotation().Yaw;
	FRotator Rot = GetActorRotation();
	Rot.Yaw = FMath::FixedTurn(Rot.Yaw, DesiredYaw, TurnRate * DeltaSeconds);

	// Önce dön, sonra ilerle; zemini takip et.
	const float Alignment = FVector::DotProduct(Rot.Vector(), ToGoal.GetSafeNormal());
	FVector NewLoc = Loc + Rot.Vector() * MoveSpeed * DeltaSeconds * FMath::Clamp(Alignment, 0.f, 1.f);
	FHitResult Ground;
	FCollisionQueryParams Params(SCENE_QUERY_STAT(KomutaTankGround), false, this);
	if (GetWorld()->LineTraceSingleByChannel(Ground, NewLoc + FVector(0.f, 0.f, 500.f), NewLoc - FVector(0.f, 0.f, 2000.f), ECC_WorldStatic, Params))
	{
		NewLoc.Z = Ground.ImpactPoint.Z;
		const FRotator GroundRot = FRotationMatrix::MakeFromZX(Ground.ImpactNormal, Rot.Vector()).Rotator();
		Rot.Pitch = FMath::FInterpTo(Rot.Pitch, GroundRot.Pitch, DeltaSeconds, 4.f);
		Rot.Roll = FMath::FInterpTo(Rot.Roll, GroundRot.Roll, DeltaSeconds, 4.f);
	}
	SetActorLocationAndRotation(NewLoc, Rot, true);
}

void AKomutaArmoredVehicle::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	// Taret her makinede çoğaltılan hedefe doğru döner.
	if (IsValid(CurrentTarget))
	{
		const FVector Local = GetActorTransform().InverseTransformPosition(CurrentTarget->GetActorLocation());
		const float DesiredYaw = Local.Rotation().Yaw;
		FRotator TurretRot = Turret->GetRelativeRotation();
		TurretRot.Yaw = FMath::FixedTurn(TurretRot.Yaw, DesiredYaw, TurretTurnRate * DeltaSeconds);
		Turret->SetRelativeRotation(TurretRot);
	}

	if (!HasAuthority())
	{
		return;
	}
	DriveTowardsGoal(DeltaSeconds);

	if (IsValid(CurrentTarget) && GetWorld()->GetTimeSeconds() - LastFireTime >= FireInterval)
	{
		const FVector Aim = (CurrentTarget->GetActorLocation() - Muzzle->GetComponentLocation()).GetSafeNormal();
		if (FVector::DotProduct(Aim, Turret->GetForwardVector()) > 0.97f)
		{
			FireCannon();
		}
	}
}

void AKomutaArmoredVehicle::FireCannon()
{
	LastFireTime = GetWorld()->GetTimeSeconds();
	const FVector Start = Muzzle->GetComponentLocation();
	const FVector Dir = FMath::VRandCone((CurrentTarget->GetActorLocation() - Start).GetSafeNormal(), FMath::DegreesToRadians(1.2f));
	FHitResult Hit;
	FCollisionQueryParams Params(SCENE_QUERY_STAT(KomutaCannon), false, this);
	const FVector End = Start + Dir * Range * 1.2f;
	const FVector Impact = GetWorld()->LineTraceSingleByChannel(Hit, Start, End, ECC_Visibility, Params) ? Hit.ImpactPoint : End;

	// Dost ateşi soldier tarafında engellenir (DamageCauser = bu araç, aynı takım).
	UGameplayStatics::ApplyRadialDamageWithFalloff(this, CannonDamage, CannonDamage * 0.2f, Impact, CannonRadius * 0.3f, CannonRadius,
		1.f, UDamageType::StaticClass(), TArray<AActor*>{ this }, this, nullptr, ECC_Visibility);
	MulticastCannonFX(Impact);
}

void AKomutaArmoredVehicle::MulticastCannonFX_Implementation(FVector_NetQuantize Impact)
{
	if (GetNetMode() == NM_DedicatedServer)
	{
		return;
	}
	if (MuzzleFX)
	{
		UNiagaraFunctionLibrary::SpawnSystemAtLocation(this, MuzzleFX, Muzzle->GetComponentLocation(), Muzzle->GetComponentRotation());
	}
	if (CannonSound)
	{
		UGameplayStatics::PlaySoundAtLocation(this, CannonSound, Muzzle->GetComponentLocation());
	}
	if (ExplosionFX)
	{
		UNiagaraFunctionLibrary::SpawnSystemAtLocation(this, ExplosionFX, Impact);
	}
	if (ExplosionSound)
	{
		UGameplayStatics::PlaySoundAtLocation(this, ExplosionSound, Impact);
	}
}
