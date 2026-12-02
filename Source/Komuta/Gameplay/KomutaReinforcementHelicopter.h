#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "KomutaReinforcementHelicopter.generated.h"

class AKomutaMissionDirector;
class UAudioComponent;

UENUM(BlueprintType)
enum class EKomutaHeliState : uint8
{
	Inbound,    // İniş bölgesine uçuş
	Deploying,  // Havada asılı, askerler halatla iniyor
	Outbound    // Ayrılış
};

/**
 * Takviye nakliye helikopteri. Haritaya girer, iniş bölgesi üzerinde alçalır,
 * askerler sırayla iki yandan halatla iner ve görev hedefine saldırır, sonra uzaklaşır.
 * BP_TransportHeli alt sınıfında gövde/rotor için Sketchfab NAKLIYE_HELIKOPTERI mesh'leri atanır.
 */
UCLASS(Blueprintable)
class KOMUTA_API AKomutaReinforcementHelicopter : public AActor
{
	GENERATED_BODY()

public:
	AKomutaReinforcementHelicopter();

	virtual void Tick(float DeltaSeconds) override;
	virtual void GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const override;

	void BeginReinforcement(AKomutaMissionDirector* InDirector, const FVector& InLandingZone, int32 InSoldierCount);

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Komuta") TObjectPtr<USceneComponent> Root;
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Komuta") TObjectPtr<UStaticMeshComponent> Body;
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Komuta") TObjectPtr<UStaticMeshComponent> MainRotor;
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Komuta") TObjectPtr<UStaticMeshComponent> TailRotor;
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Komuta") TObjectPtr<USceneComponent> RopeLeft;
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Komuta") TObjectPtr<USceneComponent> RopeRight;
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Komuta") TObjectPtr<UAudioComponent> RotorAudio;

	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float CruiseSpeed = 3200.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float HoverAltitude = 1100.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float DeployInterval = 0.8f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float MainRotorRPM = 300.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float TailRotorRPM = 1500.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta") float MaxBankDegrees = 18.f;

	UPROPERTY(ReplicatedUsing = OnRep_State, BlueprintReadOnly, Category = "Komuta") EKomutaHeliState State = EKomutaHeliState::Inbound;

	/** Blueprint: halatları göster/gizle, toz efekti (rotor yıkama) vb. */
	UFUNCTION(BlueprintImplementableEvent, Category = "Komuta") void OnStateChanged(EKomutaHeliState NewState);
	UFUNCTION(BlueprintImplementableEvent, Category = "Komuta") void OnTrooperDeployed(int32 Remaining);

private:
	UFUNCTION() void OnRep_State();
	void SetState(EKomutaHeliState NewState);
	void DeployNext();
	void FlyTowards(const FVector& Target, float DeltaSeconds, float SpeedScale);

	TWeakObjectPtr<AKomutaMissionDirector> Director;
	FVector LandingZone = FVector::ZeroVector;
	FVector ExitPoint = FVector::ZeroVector;
	int32 SoldiersRemaining = 0;
	bool bLeftSide = true;
	float StateTime = 0.f;
	FTimerHandle DeployTimer;
};
