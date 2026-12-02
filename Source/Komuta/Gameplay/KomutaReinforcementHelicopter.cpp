#include "Gameplay/KomutaReinforcementHelicopter.h"
#include "Gameplay/KomutaMissionDirector.h"
#include "Components/AudioComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/World.h"
#include "Net/UnrealNetwork.h"
#include "TimerManager.h"

AKomutaReinforcementHelicopter::AKomutaReinforcementHelicopter()
{
	PrimaryActorTick.bCanEverTick = true;
	bReplicates = true;
	SetReplicatingMovement(true);
	bAlwaysRelevant = true; // uzaktan da görünsün/duyulsun
	NetUpdateFrequency = 30.f;

	Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	RootComponent = Root;

	Body = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Body"));
	Body->SetupAttachment(Root);
	Body->SetCollisionProfileName(TEXT("BlockAllDynamic"));
	Body->SetCollisionResponseToChannel(ECC_Pawn, ECR_Ignore); // halattan inen askerler gövdeye takılmasın

	MainRotor = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("MainRotor"));
	MainRotor->SetupAttachment(Body);
	MainRotor->SetCollisionEnabled(ECollisionEnabled::NoCollision);

	TailRotor = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("TailRotor"));
	TailRotor->SetupAttachment(Body);
	TailRotor->SetCollisionEnabled(ECollisionEnabled::NoCollision);

	RopeLeft = CreateDefaultSubobject<USceneComponent>(TEXT("RopeLeft"));
	RopeLeft->SetupAttachment(Body);
	RopeLeft->SetRelativeLocation(FVector(0.f, -140.f, -120.f));

	RopeRight = CreateDefaultSubobject<USceneComponent>(TEXT("RopeRight"));
	RopeRight->SetupAttachment(Body);
	RopeRight->SetRelativeLocation(FVector(0.f, 140.f, -120.f));

	RotorAudio = CreateDefaultSubobject<UAudioComponent>(TEXT("RotorAudio"));
	RotorAudio->SetupAttachment(Root);
	RotorAudio->bAutoActivate = true;
}

void AKomutaReinforcementHelicopter::GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const
{
	Super::GetLifetimeReplicatedProps(OutLifetimeProps);
	DOREPLIFETIME(AKomutaReinforcementHelicopter, State);
}

void AKomutaReinforcementHelicopter::BeginReinforcement(AKomutaMissionDirector* InDirector, const FVector& InLandingZone, int32 InSoldierCount)
{
	Director = InDirector;
	LandingZone = InLandingZone;
	SoldiersRemaining = FMath::Max(0, InSoldierCount);
	const FVector Forward = (LandingZone - GetActorLocation()).GetSafeNormal2D();
	ExitPoint = LandingZone + Forward * 30000.f + FVector(0.f, 0.f, 5000.f);
	SetState(EKomutaHeliState::Inbound);
}

void AKomutaReinforcementHelicopter::SetState(EKomutaHeliState NewState)
{
	State = NewState;
	StateTime = 0.f;
	OnRep_State();
}

void AKomutaReinforcementHelicopter::OnRep_State()
{
	OnStateChanged(State);
}

void AKomutaReinforcementHelicopter::FlyTowards(const FVector& Target, float DeltaSeconds, float SpeedScale)
{
	const FVector Loc = GetActorLocation();
	const FVector ToTarget = Target - Loc;
	const float Dist = ToTarget.Size();
	if (Dist < KINDA_SMALL_NUMBER)
	{
		return;
	}
	const float Speed = CruiseSpeed * SpeedScale;
	const FVector NewLoc = Loc + ToTarget / Dist * FMath::Min(Dist, Speed * DeltaSeconds);

	// Burnu harekete çevir, hızlanırken öne eğil, dönüşlerde yatış yap.
	const FRotator Current = GetActorRotation();
	const float DesiredYaw = ToTarget.GetSafeNormal2D().IsNearlyZero() ? Current.Yaw : ToTarget.Rotation().Yaw;
	const float YawDelta = FRotator::NormalizeAxis(DesiredYaw - Current.Yaw);
	FRotator Desired(-12.f * SpeedScale, DesiredYaw, FMath::Clamp(YawDelta, -MaxBankDegrees, MaxBankDegrees));
	SetActorLocationAndRotation(NewLoc, FMath::RInterpTo(Current, Desired, DeltaSeconds, 1.5f));
}

void AKomutaReinforcementHelicopter::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	// Rotorlar her makinede yerel olarak döner (ağ trafiği yok).
	MainRotor->AddLocalRotation(FRotator(0.f, MainRotorRPM * 6.f * DeltaSeconds, 0.f));
	TailRotor->AddLocalRotation(FRotator(TailRotorRPM * 6.f * DeltaSeconds, 0.f, 0.f));

	if (!HasAuthority())
	{
		return;
	}
	StateTime += DeltaSeconds;
	const FVector HoverPoint = LandingZone + FVector(0.f, 0.f, HoverAltitude);

	switch (State)
	{
	case EKomutaHeliState::Inbound:
	{
		const float Dist = FVector::Dist(GetActorLocation(), HoverPoint);
		FlyTowards(HoverPoint, DeltaSeconds, FMath::Clamp(Dist / 4000.f, 0.12f, 1.f)); // yaklaşırken yavaşla
		if (Dist < 60.f)
		{
			SetState(EKomutaHeliState::Deploying);
			GetWorldTimerManager().SetTimer(DeployTimer, this, &ThisClass::DeployNext, DeployInterval, true, 1.0f);
		}
		break;
	}
	case EKomutaHeliState::Deploying:
	{
		// Hafif salınım ve seviyelenme.
		const FVector Bob(FMath::Sin(StateTime * 0.9f) * 40.f, FMath::Cos(StateTime * 0.7f) * 40.f, FMath::Sin(StateTime * 1.3f) * 25.f);
		const FRotator Level(0.f, GetActorRotation().Yaw, FMath::Sin(StateTime) * 2.f);
		SetActorLocationAndRotation(FMath::VInterpTo(GetActorLocation(), HoverPoint + Bob, DeltaSeconds, 1.f),
			FMath::RInterpTo(GetActorRotation(), Level, DeltaSeconds, 1.f));
		break;
	}
	case EKomutaHeliState::Outbound:
		FlyTowards(ExitPoint, DeltaSeconds, FMath::Clamp(StateTime / 4.f, 0.2f, 1.2f));
		if (StateTime > 25.f || FVector::Dist(GetActorLocation(), ExitPoint) < 200.f)
		{
			Destroy();
		}
		break;
	}
}

void AKomutaReinforcementHelicopter::DeployNext()
{
	if (SoldiersRemaining <= 0 || !Director.IsValid())
	{
		GetWorldTimerManager().ClearTimer(DeployTimer);
		FTimerHandle Leave;
		GetWorldTimerManager().SetTimer(Leave, FTimerDelegate::CreateWeakLambda(this, [this]() { SetState(EKomutaHeliState::Outbound); }), 2.f, false);
		return;
	}
	const USceneComponent* Rope = bLeftSide ? RopeLeft : RopeRight;
	bLeftSide = !bLeftSide;
	const FVector SpawnLoc = Rope->GetComponentLocation() - FVector(0.f, 0.f, 120.f);
	const FRotator SpawnRot(0.f, GetActorRotation().Yaw + (bLeftSide ? 90.f : -90.f), 0.f);
	Director->SpawnReinforcement(FTransform(SpawnRot, SpawnLoc));
	--SoldiersRemaining;
	OnTrooperDeployed(SoldiersRemaining);
}
