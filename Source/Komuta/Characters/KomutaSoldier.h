#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "GenericTeamAgentInterface.h"
#include "KomutaSoldier.generated.h"

class UNiagaraSystem;
class USoundBase;
class UAnimMontage;

/**
 * Oyuncu, dost asker ve düşman askerin ortak tabanı.
 * Sunucu-yetkili isabet (hitscan), takım sistemi, ragdoll ölüm, helikopterden halatla iniş.
 * Görsel/ses (Sketchfab mesh'leri, Niagara efektleri) Blueprint alt sınıflarında atanır.
 */
UCLASS(Blueprintable)
class KOMUTA_API AKomutaSoldier : public ACharacter, public IGenericTeamAgentInterface
{
	GENERATED_BODY()

public:
	AKomutaSoldier();

	virtual void GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const override;
	virtual float TakeDamage(float DamageAmount, const FDamageEvent& DamageEvent, AController* EventInstigator, AActor* DamageCauser) override;
	virtual void Landed(const FHitResult& Hit) override;

	// IGenericTeamAgentInterface
	virtual FGenericTeamId GetGenericTeamId() const override { return FGenericTeamId(TeamId); }
	virtual void SetGenericTeamId(const FGenericTeamId& NewTeamId) override { TeamId = NewTeamId.GetId(); }

	UFUNCTION(BlueprintPure, Category = "Komuta") bool IsAlive() const { return !bIsDead; }
	UFUNCTION(BlueprintPure, Category = "Komuta") float GetHealthPercent() const { return MaxHealth > 0.f ? Health / MaxHealth : 0.f; }
	UFUNCTION(BlueprintPure, Category = "Komuta") int32 GetAmmo() const { return Ammo; }
	UFUNCTION(BlueprintPure, Category = "Komuta") bool IsReloading() const { return bReloading; }

	/** AimPoint'e doğru tek atış (yayılım uygulanır). İstemcide çağrılırsa sunucuya iletilir. */
	UFUNCTION(BlueprintCallable, Category = "Komuta|Silah")
	bool FireAt(const FVector& AimPoint);

	UFUNCTION(BlueprintCallable, Category = "Komuta|Silah")
	void Reload();

	/** Helikopterden halatla iniş: düşük yer çekimiyle süzülür, yere basınca normale döner. */
	UFUNCTION(BlueprintCallable, BlueprintAuthorityOnly, Category = "Komuta")
	void StartFastRope();

	/** Sağlığı çarpanla ölçekler (elit düşmanlar). */
	void ScaleHealth(float Multiplier);

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Replicated, Category = "Komuta", meta = (ExposeOnSpawn = true))
	uint8 TeamId = 0;

	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category = "Komuta") float MaxHealth = 100.f;

	// --- Silah ---
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Komuta|Silah") TObjectPtr<USkeletalMeshComponent> WeaponMesh;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Silah") FName WeaponSocket = TEXT("hand_r");
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Silah") FName MuzzleSocket = TEXT("Muzzle");
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Silah") float Damage = 24.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Silah") float HeadshotMultiplier = 3.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Silah") float TimeBetweenShots = 0.1f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Silah") float Range = 15000.f;
	/** Derece cinsinden yayılım; AI için Controller ayrıca isabetsizlik ekler. */
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Silah") float SpreadDegrees = 0.8f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Silah") int32 MagazineSize = 30;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Silah") float ReloadTime = 2.2f;

	// --- Görsel / ses (Blueprint'te atanır) ---
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<UNiagaraSystem> MuzzleFX;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<UNiagaraSystem> TracerFX;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<UNiagaraSystem> ImpactFX;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<UNiagaraSystem> BloodFX;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<USoundBase> FireSound;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<USoundBase> ReloadSound;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<UAnimMontage> FireMontage;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|FX") TObjectPtr<UAnimMontage> ReloadMontage;

	UFUNCTION(BlueprintImplementableEvent, Category = "Komuta") void OnDied();
	UFUNCTION(BlueprintImplementableEvent, Category = "Komuta") void OnDamaged(float Amount, AActor* Causer);

protected:
	virtual void BeginPlay() override;

	UFUNCTION(Server, Unreliable)
	void ServerFireAt(FVector_NetQuantize AimPoint);

	UFUNCTION(Server, Reliable)
	void ServerReload();

	UFUNCTION(NetMulticast, Unreliable)
	void MulticastShotFX(FVector_NetQuantize TraceEnd, bool bHitPawn, FVector_NetQuantizeNormal ImpactNormal);

	UFUNCTION(NetMulticast, Reliable)
	void MulticastReloadFX();

	UFUNCTION()
	void OnRep_IsDead();

	FVector GetMuzzleLocation() const;
	void Die(AController* Killer);
	void FinishReload();

	UPROPERTY(Replicated) float Health = 100.f;
	UPROPERTY(Replicated) int32 Ammo = 30;
	UPROPERTY(Replicated) bool bReloading = false;
	UPROPERTY(ReplicatedUsing = OnRep_IsDead) bool bIsDead = false;

	float LastShotTime = -1000.f;
	float DefaultGravityScale = 1.f;
	bool bFastRoping = false;
	FTimerHandle ReloadTimer;
};
