#pragma once

#include "CoreMinimal.h"
#include "Core/KomutaTypes.h"
#include "KomutaMissionTypes.generated.h"

/** Content/Komuta/Data/Maps.json satırı. */
USTRUCT(BlueprintType)
struct KOMUTA_API FKomutaMapInfo
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) FName Id;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString DisplayName;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Description;
	/** Örn. /Game/Komuta/Maps/M_LIMAN */
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString MapPath;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString TimeOfDay;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Weather;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) bool bIsNewMap = false;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FString> SketchfabAssetKeys;
};

/** Content/Komuta/Data/Missions.json satırı. 60 görev, her 5. görev özel operasyon. */
USTRUCT(BlueprintType)
struct KOMUTA_API FKomutaMissionInfo
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Index = 0;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Chapter = 0;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Title;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Briefing;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FName MapId;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) EKomutaMissionType Type = EKomutaMissionType::Baskin;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) bool bIsSpecial = false;

	/** Toplam düşman sayısı (aynı anda en fazla Director::MaxSimultaneousEnemies kadarı sahnede olur). */
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 EnemyCount = 12;
	/** Düşmanların ne kadarı bina içinde (EnemyInterior noktaları) başlar. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float InteriorEnemyRatio = 0.5f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 EliteEnemyCount = 0;

	/** Oyuncularla birlikte saldıran dost asker sayısı. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 AllyAssaultCount = 0;

	/** Helikopterden halatla inen takviye dalgaları. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 HeliWaves = 0;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 SoldiersPerHeli = 6;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float FirstHeliDelay = 30.f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HeliWaveInterval = 75.f;

	/** Sahaya inen zırhlı birlikler (ANA_MUHAREBE_TANKI, ZIRHLI_PERSONEL_TASIYICI ...). */
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FName> ArmorUnits;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FString> Objectives;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 RecommendedPlayers = 4;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FString> SketchfabAssetKeys;
};

/** Content/Komuta/Data/Ranks.json satırı. */
USTRUCT(BlueprintType)
struct KOMUTA_API FKomutaRankInfo
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString RankName;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 RequiredMissions = 0;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString UnlockedUnit;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 MaxSquadSize = 1;
};
