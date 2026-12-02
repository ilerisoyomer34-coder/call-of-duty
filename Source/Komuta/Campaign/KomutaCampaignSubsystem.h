#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "Campaign/KomutaMissionTypes.h"
#include "KomutaCampaignSubsystem.generated.h"

class UKomutaSaveGame;

/**
 * 60 görevlik kampanya, 25 harita ve rütbe ilerlemesi.
 * Veri Content/Komuta/Data/*.json dosyalarından okunur (Tools/data/generate_campaign.py üretir),
 * böylece yeni görev/harita eklemek için C++ derlemek gerekmez.
 */
UCLASS()
class KOMUTA_API UKomutaCampaignSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	static constexpr int32 SpecialMissionInterval = 5;

	virtual void Initialize(FSubsystemCollectionBase& Collection) override;

	UFUNCTION(BlueprintCallable, Category = "Komuta|Kampanya")
	bool ReloadData();

	UFUNCTION(BlueprintPure, Category = "Komuta|Kampanya")
	int32 GetMissionCount() const { return Missions.Num(); }

	UFUNCTION(BlueprintPure, Category = "Komuta|Kampanya")
	bool GetMission(int32 MissionIndex, FKomutaMissionInfo& OutMission) const;

	UFUNCTION(BlueprintPure, Category = "Komuta|Kampanya")
	TArray<FKomutaMissionInfo> GetAllMissions() const { return Missions; }

	UFUNCTION(BlueprintPure, Category = "Komuta|Kampanya")
	bool GetMap(FName MapId, FKomutaMapInfo& OutMap) const;

	UFUNCTION(BlueprintPure, Category = "Komuta|Kampanya")
	TArray<FKomutaMapInfo> GetAllMaps() const { return Maps; }

	/** Görevin haritasının paket yolu, ör. /Game/Komuta/Maps/M_LIMAN. */
	UFUNCTION(BlueprintPure, Category = "Komuta|Kampanya")
	FString GetMissionMapPath(int32 MissionIndex) const;

	/** Her 5. görev (5, 10, 15 ... 60) özel operasyondur. */
	UFUNCTION(BlueprintPure, Category = "Komuta|Kampanya")
	static bool IsSpecialMissionIndex(int32 MissionIndex) { return MissionIndex > 0 && MissionIndex % SpecialMissionInterval == 0; }

	UFUNCTION(BlueprintCallable, Category = "Komuta|Kampanya")
	void MarkMissionCompleted(int32 MissionIndex);

	UFUNCTION(BlueprintPure, Category = "Komuta|Kampanya")
	bool IsMissionCompleted(int32 MissionIndex) const;

	/** Bir görev, öncekini bitirince açılır. Odaya katılan oyuncu host'un seçtiği görevi her zaman oynayabilir. */
	UFUNCTION(BlueprintPure, Category = "Komuta|Kampanya")
	bool IsMissionUnlocked(int32 MissionIndex) const;

	UFUNCTION(BlueprintPure, Category = "Komuta|Kampanya")
	int32 GetCompletedMissionCount() const;

	UFUNCTION(BlueprintPure, Category = "Komuta|Rütbe")
	FKomutaRankInfo GetCurrentRank() const;

	UFUNCTION(BlueprintPure, Category = "Komuta|Rütbe")
	TArray<FKomutaRankInfo> GetAllRanks() const { return Ranks; }

private:
	void LoadOrCreateSave();
	void WriteSave();

	UPROPERTY() TArray<FKomutaMapInfo> Maps;
	UPROPERTY() TArray<FKomutaMissionInfo> Missions;
	UPROPERTY() TArray<FKomutaRankInfo> Ranks;
	UPROPERTY() TObjectPtr<UKomutaSaveGame> Save;

	static const FString SaveSlot;
};
