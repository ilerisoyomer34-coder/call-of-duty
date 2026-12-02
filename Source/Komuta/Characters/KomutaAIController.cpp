#include "Characters/KomutaAIController.h"
#include "Characters/KomutaSoldier.h"
#include "Core/KomutaTypes.h"
#include "Engine/World.h"
#include "Navigation/PathFollowingComponent.h"
#include "Perception/AIPerceptionComponent.h"
#include "Perception/AISenseConfig_Sight.h"
#include "Perception/AISense_Sight.h"
#include "TimerManager.h"

AKomutaAIController::AKomutaAIController()
{
	UAIPerceptionComponent* Perception = CreateDefaultSubobject<UAIPerceptionComponent>(TEXT("Perception"));
	SightConfig = CreateDefaultSubobject<UAISenseConfig_Sight>(TEXT("SightConfig"));
	SightConfig->SightRadius = 8000.f;
	SightConfig->LoseSightRadius = 9000.f;
	SightConfig->PeripheralVisionAngleDegrees = 80.f;
	SightConfig->SetMaxAge(6.f);
	SightConfig->DetectionByAffiliation.bDetectEnemies = true;
	SightConfig->DetectionByAffiliation.bDetectNeutrals = false;
	SightConfig->DetectionByAffiliation.bDetectFriendlies = false;
	Perception->ConfigureSense(*SightConfig);
	Perception->SetDominantSense(SightConfig->GetSenseImplementation());
	SetPerceptionComponent(*Perception);
}

void AKomutaAIController::OnPossess(APawn* InPawn)
{
	Super::OnPossess(InPawn);
	if (const AKomutaSoldier* Soldier = Cast<AKomutaSoldier>(InPawn))
	{
		SetGenericTeamId(FGenericTeamId(Soldier->TeamId));
	}
	// Tüm AI'ların aynı karede düşünmemesi için rastgele başlangıç gecikmesi.
	GetWorldTimerManager().SetTimer(ThinkTimer, this, &ThisClass::Think, ThinkInterval, true, FMath::FRandRange(0.f, ThinkInterval));
}

void AKomutaAIController::OnUnPossess()
{
	GetWorldTimerManager().ClearTimer(ThinkTimer);
	Super::OnUnPossess();
}

void AKomutaAIController::SetAssaultGoal(const FVector& Goal)
{
	AssaultGoal = Goal;
	bHasGoal = true;
	bHoldPosition = false;
	if (!CurrentTarget.IsValid())
	{
		MoveToLocation(AssaultGoal, 350.f, true, true, true);
	}
}

void AKomutaAIController::NotifyAttackedBy(AActor* Attacker)
{
	if (Attacker && KomutaTeams::AreHostile(GetPawn(), Attacker))
	{
		LastAttacker = Attacker;
	}
}

static bool IsLivingTarget(const AActor* Actor)
{
	if (!IsValid(Actor))
	{
		return false;
	}
	const AKomutaSoldier* Soldier = Cast<AKomutaSoldier>(Actor);
	return !Soldier || Soldier->IsAlive();
}

AActor* AKomutaAIController::SelectTarget() const
{
	const APawn* Me = GetPawn();
	if (!Me || !GetPerceptionComponent())
	{
		return nullptr;
	}
	TArray<AActor*> Seen;
	GetPerceptionComponent()->GetCurrentlyPerceivedActors(UAISense_Sight::StaticClass(), Seen);

	AActor* Best = nullptr;
	float BestScore = TNumericLimits<float>::Max();
	for (AActor* Actor : Seen)
	{
		if (!IsLivingTarget(Actor) || !KomutaTeams::AreHostile(Me, Actor))
		{
			continue;
		}
		float Score = FVector::DistSquared(Me->GetActorLocation(), Actor->GetActorLocation());
		if (Actor == CurrentTarget.Get())
		{
			Score *= 0.6f; // hedefte ısrar et, sürekli hedef değiştirme
		}
		if (Score < BestScore)
		{
			BestScore = Score;
			Best = Actor;
		}
	}
	if (!Best && IsLivingTarget(LastAttacker.Get()) && LineOfSightTo(LastAttacker.Get()))
	{
		Best = LastAttacker.Get();
	}
	return Best;
}

void AKomutaAIController::Think()
{
	AKomutaSoldier* Soldier = Cast<AKomutaSoldier>(GetPawn());
	if (!Soldier || !Soldier->IsAlive())
	{
		return;
	}

	AActor* Target = SelectTarget();
	CurrentTarget = Target;

	if (Target)
	{
		Engage(Target);
		return;
	}

	ClearFocus(EAIFocusPriority::Gameplay);
	ShotsInBurst = 0;
	if (Soldier->GetAmmo() < Soldier->MagazineSize / 2)
	{
		Soldier->Reload(); // sakin anda şarjör değiştir
	}

	if (bHoldPosition)
	{
		// Saldırıya uğradıysa saldırganın son konumuna doğru tepki ver.
		if (LastAttacker.IsValid() && GetMoveStatus() == EPathFollowingStatus::Idle)
		{
			MoveToLocation(LastAttacker->GetActorLocation(), 1500.f, true, true, true);
		}
		return;
	}
	if (bHasGoal && GetMoveStatus() == EPathFollowingStatus::Idle
		&& FVector::DistSquared2D(Soldier->GetActorLocation(), AssaultGoal) > FMath::Square(500.f))
	{
		MoveToLocation(AssaultGoal, 350.f, true, true, true);
	}
}

void AKomutaAIController::Engage(AActor* Target)
{
	AKomutaSoldier* Soldier = CastChecked<AKomutaSoldier>(GetPawn());
	SetFocus(Target, EAIFocusPriority::Gameplay);

	const float Dist = FVector::Dist(Soldier->GetActorLocation(), Target->GetActorLocation());
	const bool bVisible = LineOfSightTo(Target);

	if (!bVisible || Dist > EngageRange)
	{
		if (!bHoldPosition || Dist < EngageRange * 0.5f)
		{
			MoveToActor(Target, PreferredRange * 0.6f, true, true, true);
		}
		return;
	}
	if (Dist > PreferredRange && !bHoldPosition)
	{
		MoveToActor(Target, PreferredRange, true, true, true);
	}
	else
	{
		StopMovement();
	}

	const float Now = GetWorld()->GetTimeSeconds();
	if (Now < NextBurstTime)
	{
		return;
	}
	if (Soldier->GetAmmo() <= 0)
	{
		Soldier->Reload();
		return;
	}

	// Göğüs hizasına nişan + mesafeye bağlı isabetsizlik.
	const float Error = AimErrorPer10m * (Dist / 1000.f);
	const FVector Aim = Target->GetActorLocation() + FVector(0.f, 0.f, 30.f) + FMath::VRand() * Error;
	if (Soldier->FireAt(Aim) && ++ShotsInBurst >= BurstLength)
	{
		ShotsInBurst = 0;
		NextBurstTime = Now + BurstPause * FMath::FRandRange(0.7f, 1.4f);
	}
}
