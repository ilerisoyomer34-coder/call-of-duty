#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameStateBase.h"
#include "Core/KomutaTypes.h"
#include "KomutaGameState.generated.h"

/** Tüm oyunculara çoğaltılan oda ve görev bilgisi (oda kodu HUD'da buradan okunur). */
UCLASS()
class KOMUTA_API AKomutaGameState : public AGameStateBase
{
	GENERATED_BODY()

public:
	virtual void GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const override;

	UPROPERTY(Replicated, BlueprintReadOnly, Category = "Komuta") FString RoomCode;
	UPROPERTY(Replicated, BlueprintReadOnly, Category = "Komuta") int32 MissionIndex = 0;
	UPROPERTY(Replicated, BlueprintReadOnly, Category = "Komuta") FString MissionTitle;
	UPROPERTY(Replicated, BlueprintReadOnly, Category = "Komuta") bool bSpecialMission = false;
	UPROPERTY(Replicated, BlueprintReadOnly, Category = "Komuta") EKomutaMissionPhase Phase = EKomutaMissionPhase::Lobby;
	UPROPERTY(Replicated, BlueprintReadOnly, Category = "Komuta") int32 EnemiesRemaining = 0;
	UPROPERTY(Replicated, BlueprintReadOnly, Category = "Komuta") int32 AlliesAlive = 0;
	UPROPERTY(Replicated, BlueprintReadOnly, Category = "Komuta") int32 HeliWavesRemaining = 0;
	/** Bir sonraki helikopter takviyesine kalan süre (sn), yoksa -1. */
	UPROPERTY(Replicated, BlueprintReadOnly, Category = "Komuta") float NextHeliEta = -1.f;
	/** Lobide host'un seçtiği bölüm. */
	UPROPERTY(Replicated, BlueprintReadOnly, Category = "Komuta") int32 SelectedMission = 1;
};
