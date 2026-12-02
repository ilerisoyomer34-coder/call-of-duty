#include "Campaign/KomutaCampaignSubsystem.h"
#include "Campaign/KomutaSaveGame.h"
#include "Komuta.h"
#include "JsonObjectConverter.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"

const FString UKomutaCampaignSubsystem::SaveSlot = TEXT("KomutaKampanya");

namespace
{
	template <typename T>
	bool LoadStructArray(const TCHAR* FileName, TArray<T>& Out)
	{
		const FString Path = FPaths::ProjectContentDir() / TEXT("Komuta/Data") / FileName;
		FString Json;
		if (!FFileHelper::LoadFileToString(Json, *Path))
		{
			UE_LOG(LogKomuta, Error, TEXT("Kampanya verisi okunamadi: %s"), *Path);
			return false;
		}
		Out.Reset();
		if (!FJsonObjectConverter::JsonArrayStringToUStruct(Json, &Out, 0, 0))
		{
			UE_LOG(LogKomuta, Error, TEXT("Kampanya verisi ayristirilamadi: %s"), *Path);
			return false;
		}
		return true;
	}
}

void UKomutaCampaignSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
	Super::Initialize(Collection);
	ReloadData();
	LoadOrCreateSave();
}

bool UKomutaCampaignSubsystem::ReloadData()
{
	const bool bOk = LoadStructArray(TEXT("Maps.json"), Maps)
		&& LoadStructArray(TEXT("Missions.json"), Missions)
		&& LoadStructArray(TEXT("Ranks.json"), Ranks);

	Missions.Sort([](const FKomutaMissionInfo& A, const FKomutaMissionInfo& B) { return A.Index < B.Index; });
	Ranks.Sort([](const FKomutaRankInfo& A, const FKomutaRankInfo& B) { return A.RequiredMissions < B.RequiredMissions; });

	UE_LOG(LogKomuta, Log, TEXT("Kampanya yuklendi: %d harita, %d gorev, %d rutbe"), Maps.Num(), Missions.Num(), Ranks.Num());
	return bOk;
}

bool UKomutaCampaignSubsystem::GetMission(int32 MissionIndex, FKomutaMissionInfo& OutMission) const
{
	for (const FKomutaMissionInfo& M : Missions)
	{
		if (M.Index == MissionIndex)
		{
			OutMission = M;
			return true;
		}
	}
	return false;
}

bool UKomutaCampaignSubsystem::GetMap(FName MapId, FKomutaMapInfo& OutMap) const
{
	for (const FKomutaMapInfo& M : Maps)
	{
		if (M.Id == MapId)
		{
			OutMap = M;
			return true;
		}
	}
	return false;
}

FString UKomutaCampaignSubsystem::GetMissionMapPath(int32 MissionIndex) const
{
	FKomutaMissionInfo Mission;
	FKomutaMapInfo Map;
	if (GetMission(MissionIndex, Mission) && GetMap(Mission.MapId, Map))
	{
		return Map.MapPath;
	}
	return FString();
}

void UKomutaCampaignSubsystem::LoadOrCreateSave()
{
	Save = Cast<UKomutaSaveGame>(UGameplayStatics::LoadGameFromSlot(SaveSlot, 0));
	if (!Save)
	{
		Save = Cast<UKomutaSaveGame>(UGameplayStatics::CreateSaveGameObject(UKomutaSaveGame::StaticClass()));
	}
}

void UKomutaCampaignSubsystem::WriteSave()
{
	if (Save)
	{
		UGameplayStatics::AsyncSaveGameToSlot(Save, SaveSlot, 0);
	}
}

void UKomutaCampaignSubsystem::MarkMissionCompleted(int32 MissionIndex)
{
	if (Save && MissionIndex > 0 && !Save->CompletedMissions.Contains(MissionIndex))
	{
		Save->CompletedMissions.Add(MissionIndex);
		WriteSave();
	}
}

bool UKomutaCampaignSubsystem::IsMissionCompleted(int32 MissionIndex) const
{
	return Save && Save->CompletedMissions.Contains(MissionIndex);
}

bool UKomutaCampaignSubsystem::IsMissionUnlocked(int32 MissionIndex) const
{
	return MissionIndex == 1 || IsMissionCompleted(MissionIndex) || IsMissionCompleted(MissionIndex - 1);
}

int32 UKomutaCampaignSubsystem::GetCompletedMissionCount() const
{
	return Save ? Save->CompletedMissions.Num() : 0;
}

FKomutaRankInfo UKomutaCampaignSubsystem::GetCurrentRank() const
{
	FKomutaRankInfo Result;
	const int32 Done = GetCompletedMissionCount();
	for (const FKomutaRankInfo& R : Ranks)
	{
		if (Done >= R.RequiredMissions)
		{
			Result = R;
		}
	}
	return Result;
}
