#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "Core/KomutaTypes.h"
#include "KomutaSpawnPoint.generated.h"

class UArrowComponent;
class UBillboardComponent;

/**
 * Level tasarımcısının haritaya yerleştirdiği işaret.
 * Örn. bina içine 10 adet EnemyInterior, bina önüne 4 AllyAssault, havaya 1 HeliEntry,
 * meydana 1 HeliLandingZone, yola 2 VehicleSpawn, binanın çatı katına 1 Objective.
 */
UCLASS()
class KOMUTA_API AKomutaSpawnPoint : public AActor
{
	GENERATED_BODY()

public:
	AKomutaSpawnPoint();

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Komuta")
	EKomutaSpawnRole Role = EKomutaSpawnRole::EnemyInterior;

	/** İsteğe bağlı: sadece bu görevlerde kullan (boş = her görev). Aynı haritayı farklı görevlerde farklı kurmak için. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Komuta")
	TArray<int32> OnlyForMissions;

	/** Noktanın etrafına dağıtma yarıçapı (aynı noktaya birden çok asker çıkarken). */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Komuta")
	float ScatterRadius = 250.f;

	bool IsActiveFor(int32 MissionIndex) const { return OnlyForMissions.Num() == 0 || OnlyForMissions.Contains(MissionIndex); }

#if WITH_EDITORONLY_DATA
	UPROPERTY() TObjectPtr<UArrowComponent> Arrow;
	UPROPERTY() TObjectPtr<UBillboardComponent> Billboard;
#endif
};
