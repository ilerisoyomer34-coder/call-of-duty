#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "GenericTeamAgentInterface.h"
#include "KomutaArmoredVehicle.generated.h"

class UNiagaraSystem;
class USoundBase;

/**
 * Dost tank / zırhlı araç (özel operasyonlarda). Görev hedefine doğru yol alır,
 * menzildeki düşman askerlerine taret çevirip top atışı yapar (alan hasarı).
 * BP_Tank, BP_APC vb. alt sınıflarda Sketchfab mesh'leri Hull/Turret'e atanır.
 */
UCLASS(Blueprintable)
class KOMUTA_API AKomutaArmoredVehicle : public AActor, public IGenericTeamAgentInterface
{
	GENERATED_BODY()

public:
	AKomutaArmoredVehicle();

	virtual void Tick(float DeltaSeconds) override;
	virtual void GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const override;
	virtual FGenericTeamId GetGenericTeamId() const override { return FGenericTeamId(TeamId); }

	void SetAdvanceGoal(const FVector& Goal) { AdvanceGoal = Goal; bHasGoal = true; }

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Komuta") TObjectPtr<UStaticMeshComponent> Hull;
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Komuta") TObjectPtr<UStaticMeshComponent> Turret;
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Komuta") TObjectPtr<USceneComponent> Muzzle;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Komuta") uint8 TeamId = 0;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float MoveSpeed = 380.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float TurnRate = 35.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float StopDistance = 2500.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float TurretTurnRate = 45.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float Range = 9000.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float FireInterval = 4.5f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float CannonDamage = 250.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float CannonRadius = 550.f;
	/** Araç hareketsizken mi ateş eder (APC=false: hareket hâlinde de atar). */
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") bool bStopToFire = true;

	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<UNiagaraSystem> MuzzleFX;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<UNiagaraSystem> ExplosionFX;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<USoundBase> CannonSound;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<USoundBase> ExplosionSound;

private:
	void ScanForTarget();
	void FireCannon();
	void DriveTowardsGoal(float DeltaSeconds);

	UFUNCTION(NetMulticast, Unreliable)
	void MulticastCannonFX(FVector_NetQuantize Impact);

	UPROPERTY(Replicated) TObjectPtr<AActor> CurrentTarget;

	FVector AdvanceGoal = FVector::ZeroVector;
	bool bHasGoal = false;
	float LastFireTime = -100.f;
	FTimerHandle ScanTimer;

protected:
	virtual void BeginPlay() override;
};
