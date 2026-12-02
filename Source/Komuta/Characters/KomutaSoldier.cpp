#include "Characters/KomutaSoldier.h"
#include "Characters/KomutaAIController.h"
#include "Core/KomutaTypes.h"
#include "Gameplay/KomutaCoopGameMode.h"
#include "Animation/AnimMontage.h"
#include "Components/CapsuleComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Engine/DamageEvents.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Kismet/GameplayStatics.h"
#include "Net/UnrealNetwork.h"
#include "NiagaraComponent.h"
#include "NiagaraFunctionLibrary.h"
#include "TimerManager.h"

AKomutaSoldier::AKomutaSoldier()
{
	bReplicates = true;
	SetReplicatingMovement(true);
	AutoPossessAI = EAutoPossessAI::PlacedInWorldOrSpawned;
	AIControllerClass = AKomutaAIController::StaticClass();

	GetCapsuleComponent()->InitCapsuleSize(42.f, 92.f);
	GetMesh()->SetRelativeLocationAndRotation(FVector(0.f, 0.f, -92.f), FRotator(0.f, -90.f, 0.f));
	GetMesh()->VisibilityBasedAnimTickOption = EVisibilityBasedAnimTickOption::OnlyTickPoseWhenRendered;

	UCharacterMovementComponent* Move = GetCharacterMovement();
	Move->MaxWalkSpeed = 420.f;
	Move->MaxWalkSpeedCrouched = 220.f;
	Move->NavAgentProps.bCanCrouch = true;
	Move->bOrientRotationToMovement = true;
	Move->RotationRate = FRotator(0.f, 540.f, 0.f);

	WeaponMesh = CreateDefaultSubobject<USkeletalMeshComponent>(TEXT("WeaponMesh"));
	WeaponMesh->SetupAttachment(GetMesh(), WeaponSocket);
	WeaponMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
}

void AKomutaSoldier::BeginPlay()
{
	Super::BeginPlay();
	if (WeaponMesh && GetMesh()->DoesSocketExist(WeaponSocket))
	{
		WeaponMesh->AttachToComponent(GetMesh(), FAttachmentTransformRules::SnapToTargetNotIncludingScale, WeaponSocket);
	}
	if (HasAuthority())
	{
		Health = MaxHealth;
		Ammo = MagazineSize;
	}
	DefaultGravityScale = GetCharacterMovement()->GravityScale;
}

void AKomutaSoldier::GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const
{
	Super::GetLifetimeReplicatedProps(OutLifetimeProps);
	DOREPLIFETIME(AKomutaSoldier, TeamId);
	DOREPLIFETIME(AKomutaSoldier, Health);
	DOREPLIFETIME_CONDITION(AKomutaSoldier, Ammo, COND_OwnerOnly);
	DOREPLIFETIME(AKomutaSoldier, bReloading);
	DOREPLIFETIME(AKomutaSoldier, bIsDead);
}

void AKomutaSoldier::ScaleHealth(float Multiplier)
{
	MaxHealth *= Multiplier;
	Health = MaxHealth;
}

FVector AKomutaSoldier::GetMuzzleLocation() const
{
	if (WeaponMesh && WeaponMesh->GetSkeletalMeshAsset() && WeaponMesh->DoesSocketExist(MuzzleSocket))
	{
		return WeaponMesh->GetSocketLocation(MuzzleSocket);
	}
	FVector EyeLoc;
	FRotator EyeRot;
	GetActorEyesViewPoint(EyeLoc, EyeRot);
	return EyeLoc + EyeRot.Vector() * 50.f;
}

bool AKomutaSoldier::FireAt(const FVector& AimPoint)
{
	if (!HasAuthority())
	{
		ServerFireAt(AimPoint);
		return true;
	}

	UWorld* World = GetWorld();
	const float Now = World->GetTimeSeconds();
	if (bIsDead || bReloading || Now - LastShotTime < TimeBetweenShots * 0.9f)
	{
		return false;
	}
	if (Ammo <= 0)
	{
		Reload();
		return false;
	}
	LastShotTime = Now;
	--Ammo;

	const FVector Start = GetMuzzleLocation();
	const FVector Dir = FMath::VRandCone((AimPoint - Start).GetSafeNormal(), FMath::DegreesToRadians(SpreadDegrees));
	const FVector End = Start + Dir * Range;

	FCollisionQueryParams Params(SCENE_QUERY_STAT(KomutaShot), true, this);
	Params.bReturnPhysicalMaterial = true;
	FHitResult Hit;
	const bool bHit = World->LineTraceSingleByChannel(Hit, Start, End, ECC_Visibility, Params);

	bool bHitPawn = false;
	if (bHit && Hit.GetActor())
	{
		bHitPawn = Hit.GetActor()->IsA<APawn>();
		const bool bHeadshot = Hit.BoneName.ToString().Contains(TEXT("head"));
		UGameplayStatics::ApplyPointDamage(Hit.GetActor(), Damage * (bHeadshot ? HeadshotMultiplier : 1.f),
			Dir, Hit, GetController(), this, UDamageType::StaticClass());
	}
	MulticastShotFX(bHit ? Hit.ImpactPoint : End, bHitPawn, bHit ? Hit.ImpactNormal : -Dir);
	return true;
}

void AKomutaSoldier::ServerFireAt_Implementation(FVector_NetQuantize AimPoint)
{
	FireAt(AimPoint);
}

void AKomutaSoldier::MulticastShotFX_Implementation(FVector_NetQuantize TraceEnd, bool bHitPawn, FVector_NetQuantizeNormal ImpactNormal)
{
	if (GetNetMode() == NM_DedicatedServer)
	{
		return;
	}
	const FVector Muzzle = GetMuzzleLocation();
	if (MuzzleFX)
	{
		if (WeaponMesh && WeaponMesh->GetSkeletalMeshAsset())
		{
			UNiagaraFunctionLibrary::SpawnSystemAttached(MuzzleFX, WeaponMesh, MuzzleSocket, FVector::ZeroVector, FRotator::ZeroRotator, EAttachLocation::SnapToTarget, true);
		}
		else
		{
			UNiagaraFunctionLibrary::SpawnSystemAtLocation(this, MuzzleFX, Muzzle, GetActorRotation());
		}
	}
	if (TracerFX)
	{
		if (UNiagaraComponent* Tracer = UNiagaraFunctionLibrary::SpawnSystemAtLocation(this, TracerFX, Muzzle))
		{
			Tracer->SetVectorParameter(TEXT("BeamEnd"), TraceEnd);
		}
	}
	if (UNiagaraSystem* Impact = bHitPawn ? BloodFX.Get() : ImpactFX.Get())
	{
		UNiagaraFunctionLibrary::SpawnSystemAtLocation(this, Impact, TraceEnd, ImpactNormal.Rotation());
	}
	if (FireSound)
	{
		UGameplayStatics::PlaySoundAtLocation(this, FireSound, Muzzle);
	}
	if (FireMontage)
	{
		PlayAnimMontage(FireMontage);
	}
}

void AKomutaSoldier::Reload()
{
	if (!HasAuthority())
	{
		ServerReload();
		return;
	}
	if (bIsDead || bReloading || Ammo >= MagazineSize)
	{
		return;
	}
	bReloading = true;
	MulticastReloadFX();
	GetWorldTimerManager().SetTimer(ReloadTimer, this, &ThisClass::FinishReload, ReloadTime, false);
}

void AKomutaSoldier::ServerReload_Implementation()
{
	Reload();
}

void AKomutaSoldier::FinishReload()
{
	bReloading = false;
	Ammo = MagazineSize;
}

void AKomutaSoldier::MulticastReloadFX_Implementation()
{
	if (ReloadMontage)
	{
		PlayAnimMontage(ReloadMontage);
	}
	if (ReloadSound)
	{
		UGameplayStatics::PlaySoundAtLocation(this, ReloadSound, GetActorLocation());
	}
}

float AKomutaSoldier::TakeDamage(float DamageAmount, const FDamageEvent& DamageEvent, AController* EventInstigator, AActor* DamageCauser)
{
	if (!HasAuthority() || bIsDead)
	{
		return 0.f;
	}
	// Dost ateşi kapalı (oyuncular, dost askerler, tanklar aynı takım).
	const AActor* Attacker = DamageCauser ? DamageCauser : (EventInstigator ? EventInstigator->GetPawn() : nullptr);
	if (Attacker && Attacker != this && !KomutaTeams::AreHostile(this, Attacker))
	{
		return 0.f;
	}

	const float Applied = Super::TakeDamage(DamageAmount, DamageEvent, EventInstigator, DamageCauser);
	Health = FMath::Max(0.f, Health - Applied);
	OnDamaged(Applied, DamageCauser);

	if (AKomutaAIController* AI = Cast<AKomutaAIController>(GetController()))
	{
		AI->NotifyAttackedBy(DamageCauser);
	}
	if (Health <= 0.f)
	{
		Die(EventInstigator);
	}
	return Applied;
}

void AKomutaSoldier::Die(AController* Killer)
{
	bIsDead = true;
	GetWorldTimerManager().ClearTimer(ReloadTimer);
	OnRep_IsDead();

	if (AKomutaCoopGameMode* GM = GetWorld()->GetAuthGameMode<AKomutaCoopGameMode>())
	{
		GM->NotifySoldierKilled(this, Killer);
	}
	if (AController* C = GetController(); C && !C->IsPlayerController())
	{
		DetachFromControllerPendingDestroy();
	}
	SetLifeSpan(45.f);
}

void AKomutaSoldier::OnRep_IsDead()
{
	if (!bIsDead)
	{
		return;
	}
	GetCharacterMovement()->DisableMovement();
	GetCapsuleComponent()->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	USkeletalMeshComponent* MeshComp = GetMesh();
	MeshComp->SetCollisionProfileName(TEXT("Ragdoll"));
	MeshComp->SetAllBodiesSimulatePhysics(true);
	MeshComp->SetSimulatePhysics(true);
	MeshComp->WakeAllRigidBodies();
	MeshComp->bBlendPhysics = true;
	OnDied();
}

void AKomutaSoldier::StartFastRope()
{
	bFastRoping = true;
	GetCharacterMovement()->GravityScale = 0.25f;
	GetCharacterMovement()->SetMovementMode(MOVE_Falling);
}

void AKomutaSoldier::Landed(const FHitResult& Hit)
{
	Super::Landed(Hit);
	if (bFastRoping)
	{
		bFastRoping = false;
		GetCharacterMovement()->GravityScale = DefaultGravityScale;
	}
}
