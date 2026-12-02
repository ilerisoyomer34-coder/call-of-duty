#pragma once

#include "CoreMinimal.h"
#include "AIController.h"
#include "KomutaAIController.generated.h"

class UAISenseConfig_Sight;
class AKomutaSoldier;

/**
 * Dost ve düşman askerlerin yapay zekâsı.
 *  - Görüş algısı ile düşman takımı tespit eder (dost ateşi yok).
 *  - Hedef varsa: siper mesafesine yaklaşır, kısa seriler hâlinde ateş eder.
 *  - Hedef yoksa: verilen saldırı hedefine (görev hedefi / oyuncu komutu) ilerler.
 *  - Bina içi düşmanlar (bHoldPosition) mevzisini korur, saldırılınca karşılık verir.
 */
UCLASS()
class KOMUTA_API AKomutaAIController : public AAIController
{
	GENERATED_BODY()

public:
	AKomutaAIController();

	virtual void OnPossess(APawn* InPawn) override;
	virtual void OnUnPossess() override;

	UFUNCTION(BlueprintCallable, Category = "Komuta|AI")
	void SetAssaultGoal(const FVector& Goal);

	UFUNCTION(BlueprintCallable, Category = "Komuta|AI")
	void SetHoldPosition(bool bHold) { bHoldPosition = bHold; }

	void NotifyAttackedBy(AActor* Attacker);

	UPROPERTY(EditDefaultsOnly, Category = "Komuta|AI") float ThinkInterval = 0.2f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|AI") float EngageRange = 7000.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|AI") float PreferredRange = 2200.f;
	/** Ek isabetsizlik (cm, 10 m başına). Zorluk ayarı için. */
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|AI") float AimErrorPer10m = 35.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|AI") int32 BurstLength = 4;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|AI") float BurstPause = 0.8f;

protected:
	UPROPERTY(VisibleAnywhere, Category = "Komuta|AI") TObjectPtr<UAISenseConfig_Sight> SightConfig;

private:
	void Think();
	AActor* SelectTarget() const;
	void Engage(AActor* Target);

	TWeakObjectPtr<AActor> CurrentTarget;
	TWeakObjectPtr<AActor> LastAttacker;
	FVector AssaultGoal = FVector::ZeroVector;
	bool bHasGoal = false;
	bool bHoldPosition = false;
	int32 ShotsInBurst = 0;
	float NextBurstTime = 0.f;
	FTimerHandle ThinkTimer;
};
