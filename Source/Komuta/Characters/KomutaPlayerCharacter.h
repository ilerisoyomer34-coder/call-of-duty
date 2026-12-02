#pragma once

#include "CoreMinimal.h"
#include "Characters/KomutaSoldier.h"
#include "InputActionValue.h"
#include "KomutaPlayerCharacter.generated.h"

class USpringArmComponent;
class UCameraComponent;
class UInputMappingContext;
class UInputAction;

/**
 * Üçüncü şahıs (TPS) oyuncu karakteri: omuz üstü kamera, nişan alma, koşma,
 * ve takım komutu (nişan alınan noktaya yakındaki dost askerleri gönderir).
 * Input Action asset'leri Blueprint alt sınıfında (BP_Player) atanır.
 */
UCLASS(Blueprintable)
class KOMUTA_API AKomutaPlayerCharacter : public AKomutaSoldier
{
	GENERATED_BODY()

public:
	AKomutaPlayerCharacter();

	virtual void Tick(float DeltaSeconds) override;
	virtual void SetupPlayerInputComponent(UInputComponent* PlayerInputComponent) override;
	virtual void PawnClientRestart() override;
	virtual void GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const override;

	UFUNCTION(BlueprintPure, Category = "Komuta") bool IsAiming() const { return bAiming; }

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Kamera") TObjectPtr<USpringArmComponent> CameraBoom;
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Kamera") TObjectPtr<UCameraComponent> FollowCamera;

	UPROPERTY(EditDefaultsOnly, Category = "Kamera") float HipArmLength = 280.f;
	UPROPERTY(EditDefaultsOnly, Category = "Kamera") float AimArmLength = 140.f;
	UPROPERTY(EditDefaultsOnly, Category = "Kamera") float HipFOV = 90.f;
	UPROPERTY(EditDefaultsOnly, Category = "Kamera") float AimFOV = 65.f;
	UPROPERTY(EditDefaultsOnly, Category = "Hareket") float WalkSpeed = 420.f;
	UPROPERTY(EditDefaultsOnly, Category = "Hareket") float SprintSpeed = 680.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float SquadCommandRadius = 4000.f;

	UPROPERTY(EditDefaultsOnly, Category = "Girdi") TObjectPtr<UInputMappingContext> DefaultMappingContext;
	UPROPERTY(EditDefaultsOnly, Category = "Girdi") TObjectPtr<UInputAction> MoveAction;
	UPROPERTY(EditDefaultsOnly, Category = "Girdi") TObjectPtr<UInputAction> LookAction;
	UPROPERTY(EditDefaultsOnly, Category = "Girdi") TObjectPtr<UInputAction> JumpAction;
	UPROPERTY(EditDefaultsOnly, Category = "Girdi") TObjectPtr<UInputAction> FireAction;
	UPROPERTY(EditDefaultsOnly, Category = "Girdi") TObjectPtr<UInputAction> AimAction;
	UPROPERTY(EditDefaultsOnly, Category = "Girdi") TObjectPtr<UInputAction> ReloadAction;
	UPROPERTY(EditDefaultsOnly, Category = "Girdi") TObjectPtr<UInputAction> SprintAction;
	UPROPERTY(EditDefaultsOnly, Category = "Girdi") TObjectPtr<UInputAction> CrouchAction;
	/** "Takım: buraya ilerle!" */
	UPROPERTY(EditDefaultsOnly, Category = "Girdi") TObjectPtr<UInputAction> SquadCommandAction;

	UFUNCTION(BlueprintImplementableEvent, Category = "Komuta") void OnSquadCommandIssued(FVector Location, int32 SoldiersOrdered);

protected:
	void Move(const FInputActionValue& Value);
	void Look(const FInputActionValue& Value);
	void FirePressed();
	void FireReleased();
	void AimPressed();
	void AimReleased();
	void SprintPressed();
	void SprintReleased();
	void ToggleCrouch();
	void ReloadPressed();
	void SquadCommand();

	FVector ComputeAimPoint() const;
	void FireTick();
	void SetAiming(bool bNewAiming);
	void SetSprinting(bool bNewSprinting);

	UFUNCTION(Server, Reliable) void ServerSetAiming(bool bNewAiming);
	UFUNCTION(Server, Reliable) void ServerSetSprinting(bool bNewSprinting);
	UFUNCTION(Server, Reliable) void ServerSquadCommand(FVector_NetQuantize Location);
	UFUNCTION(Client, Reliable) void ClientSquadCommandResult(FVector_NetQuantize Location, int32 Count);

	UPROPERTY(Replicated) bool bAiming = false;
	UPROPERTY(Replicated) bool bSprinting = false;

	FTimerHandle AutoFireTimer;
};
