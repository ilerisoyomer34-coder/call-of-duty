#include "Characters/KomutaPlayerCharacter.h"
#include "Characters/KomutaAIController.h"
#include "Camera/CameraComponent.h"
#include "EngineUtils.h"
#include "EnhancedInputComponent.h"
#include "EnhancedInputSubsystems.h"
#include "Engine/LocalPlayer.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "Net/UnrealNetwork.h"
#include "TimerManager.h"

AKomutaPlayerCharacter::AKomutaPlayerCharacter()
{
	PrimaryActorTick.bCanEverTick = true;
	AutoPossessAI = EAutoPossessAI::Disabled;
	TeamId = 0;
	MaxHealth = 150.f;
	SpreadDegrees = 0.4f;

	bUseControllerRotationYaw = false;
	CameraBoom = CreateDefaultSubobject<USpringArmComponent>(TEXT("CameraBoom"));
	CameraBoom->SetupAttachment(RootComponent);
	CameraBoom->TargetArmLength = HipArmLength;
	CameraBoom->SocketOffset = FVector(0.f, 65.f, 60.f); // omuz üstü
	CameraBoom->bUsePawnControlRotation = true;
	CameraBoom->bEnableCameraLag = true;
	CameraBoom->CameraLagSpeed = 18.f;

	FollowCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("FollowCamera"));
	FollowCamera->SetupAttachment(CameraBoom, USpringArmComponent::SocketName);
	FollowCamera->bUsePawnControlRotation = false;
	FollowCamera->PostProcessSettings.bOverride_MotionBlurAmount = true;
	FollowCamera->PostProcessSettings.MotionBlurAmount = 0.35f;
}

void AKomutaPlayerCharacter::GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const
{
	Super::GetLifetimeReplicatedProps(OutLifetimeProps);
	DOREPLIFETIME(AKomutaPlayerCharacter, bAiming);
	DOREPLIFETIME(AKomutaPlayerCharacter, bSprinting);
}

void AKomutaPlayerCharacter::PawnClientRestart()
{
	Super::PawnClientRestart();
	if (const APlayerController* PC = Cast<APlayerController>(GetController()))
	{
		if (UEnhancedInputLocalPlayerSubsystem* Input = ULocalPlayer::GetSubsystem<UEnhancedInputLocalPlayerSubsystem>(PC->GetLocalPlayer()))
		{
			if (DefaultMappingContext)
			{
				Input->AddMappingContext(DefaultMappingContext, 0);
			}
		}
	}
}

void AKomutaPlayerCharacter::SetupPlayerInputComponent(UInputComponent* PlayerInputComponent)
{
	Super::SetupPlayerInputComponent(PlayerInputComponent);
	UEnhancedInputComponent* Input = Cast<UEnhancedInputComponent>(PlayerInputComponent);
	if (!Input)
	{
		return;
	}
	if (MoveAction) Input->BindAction(MoveAction, ETriggerEvent::Triggered, this, &ThisClass::Move);
	if (LookAction) Input->BindAction(LookAction, ETriggerEvent::Triggered, this, &ThisClass::Look);
	if (JumpAction)
	{
		Input->BindAction(JumpAction, ETriggerEvent::Started, this, &ACharacter::Jump);
		Input->BindAction(JumpAction, ETriggerEvent::Completed, this, &ACharacter::StopJumping);
	}
	if (FireAction)
	{
		Input->BindAction(FireAction, ETriggerEvent::Started, this, &ThisClass::FirePressed);
		Input->BindAction(FireAction, ETriggerEvent::Completed, this, &ThisClass::FireReleased);
	}
	if (AimAction)
	{
		Input->BindAction(AimAction, ETriggerEvent::Started, this, &ThisClass::AimPressed);
		Input->BindAction(AimAction, ETriggerEvent::Completed, this, &ThisClass::AimReleased);
	}
	if (SprintAction)
	{
		Input->BindAction(SprintAction, ETriggerEvent::Started, this, &ThisClass::SprintPressed);
		Input->BindAction(SprintAction, ETriggerEvent::Completed, this, &ThisClass::SprintReleased);
	}
	if (CrouchAction) Input->BindAction(CrouchAction, ETriggerEvent::Started, this, &ThisClass::ToggleCrouch);
	if (ReloadAction) Input->BindAction(ReloadAction, ETriggerEvent::Started, this, &ThisClass::ReloadPressed);
	if (SquadCommandAction) Input->BindAction(SquadCommandAction, ETriggerEvent::Started, this, &ThisClass::SquadCommand);
}

void AKomutaPlayerCharacter::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (IsLocallyControlled())
	{
		CameraBoom->TargetArmLength = FMath::FInterpTo(CameraBoom->TargetArmLength, bAiming ? AimArmLength : HipArmLength, DeltaSeconds, 12.f);
		FollowCamera->SetFieldOfView(FMath::FInterpTo(FollowCamera->FieldOfView, bAiming ? AimFOV : HipFOV, DeltaSeconds, 12.f));
	}
}

void AKomutaPlayerCharacter::Move(const FInputActionValue& Value)
{
	const FVector2D Axis = Value.Get<FVector2D>();
	if (!Controller || !IsAlive())
	{
		return;
	}
	const FRotator Yaw(0.f, Controller->GetControlRotation().Yaw, 0.f);
	AddMovementInput(FRotationMatrix(Yaw).GetUnitAxis(EAxis::X), Axis.Y);
	AddMovementInput(FRotationMatrix(Yaw).GetUnitAxis(EAxis::Y), Axis.X);
}

void AKomutaPlayerCharacter::Look(const FInputActionValue& Value)
{
	const FVector2D Axis = Value.Get<FVector2D>();
	AddControllerYawInput(Axis.X);
	AddControllerPitchInput(Axis.Y);
}

FVector AKomutaPlayerCharacter::ComputeAimPoint() const
{
	// Kameranın ortasından (nişangâh) ileri ışın: namludan bu noktaya ateş edilir.
	const FVector CamLoc = FollowCamera->GetComponentLocation();
	const FVector CamDir = FollowCamera->GetForwardVector();
	const FVector End = CamLoc + CamDir * Range;
	FCollisionQueryParams Params(SCENE_QUERY_STAT(KomutaAim), true, this);
	FHitResult Hit;
	return GetWorld()->LineTraceSingleByChannel(Hit, CamLoc + CamDir * CameraBoom->TargetArmLength, End, ECC_Visibility, Params)
		? Hit.ImpactPoint : End;
}

void AKomutaPlayerCharacter::FireTick()
{
	if (!IsAlive())
	{
		FireReleased();
		return;
	}
	if (GetAmmo() <= 0 && !IsReloading())
	{
		Reload();
		return;
	}
	FireAt(ComputeAimPoint());
}

void AKomutaPlayerCharacter::FirePressed()
{
	SetSprinting(false);
	bUseControllerRotationYaw = true;
	FireTick();
	GetWorldTimerManager().SetTimer(AutoFireTimer, this, &ThisClass::FireTick, TimeBetweenShots, true);
}

void AKomutaPlayerCharacter::FireReleased()
{
	GetWorldTimerManager().ClearTimer(AutoFireTimer);
	bUseControllerRotationYaw = bAiming;
}

void AKomutaPlayerCharacter::AimPressed() { SetAiming(true); }
void AKomutaPlayerCharacter::AimReleased() { SetAiming(false); }
void AKomutaPlayerCharacter::SprintPressed() { SetSprinting(true); }
void AKomutaPlayerCharacter::SprintReleased() { SetSprinting(false); }
void AKomutaPlayerCharacter::ReloadPressed() { Reload(); }

void AKomutaPlayerCharacter::ToggleCrouch()
{
	bIsCrouched ? UnCrouch() : Crouch();
}

void AKomutaPlayerCharacter::SetAiming(bool bNewAiming)
{
	bAiming = bNewAiming;
	bUseControllerRotationYaw = bNewAiming;
	GetCharacterMovement()->bOrientRotationToMovement = !bNewAiming;
	if (bNewAiming)
	{
		SetSprinting(false);
	}
	if (!HasAuthority())
	{
		ServerSetAiming(bNewAiming);
	}
}

void AKomutaPlayerCharacter::ServerSetAiming_Implementation(bool bNewAiming)
{
	SetAiming(bNewAiming);
}

void AKomutaPlayerCharacter::SetSprinting(bool bNewSprinting)
{
	bSprinting = bNewSprinting && !bAiming;
	GetCharacterMovement()->MaxWalkSpeed = bSprinting ? SprintSpeed : WalkSpeed;
	if (!HasAuthority())
	{
		ServerSetSprinting(bSprinting);
	}
}

void AKomutaPlayerCharacter::ServerSetSprinting_Implementation(bool bNewSprinting)
{
	SetSprinting(bNewSprinting);
}

void AKomutaPlayerCharacter::SquadCommand()
{
	ServerSquadCommand(ComputeAimPoint());
}

void AKomutaPlayerCharacter::ServerSquadCommand_Implementation(FVector_NetQuantize Location)
{
	int32 Count = 0;
	for (TActorIterator<AKomutaSoldier> It(GetWorld()); It; ++It)
	{
		AKomutaSoldier* Ally = *It;
		if (Ally == this || !Ally->IsAlive() || Ally->TeamId != TeamId || Ally->IsPlayerControlled())
		{
			continue;
		}
		if (FVector::DistSquared(Ally->GetActorLocation(), GetActorLocation()) > FMath::Square(SquadCommandRadius))
		{
			continue;
		}
		if (AKomutaAIController* AI = Cast<AKomutaAIController>(Ally->GetController()))
		{
			AI->SetAssaultGoal(Location);
			++Count;
		}
	}
	ClientSquadCommandResult(Location, Count);
}

void AKomutaPlayerCharacter::ClientSquadCommandResult_Implementation(FVector_NetQuantize Location, int32 Count)
{
	OnSquadCommandIssued(Location, Count);
}
