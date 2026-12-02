#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "Campaign/KomutaMissionTypes.h"
#include "KomutaCoopGameMode.generated.h"

class AKomutaMissionDirector;
class AKomutaSoldier;

/**
 * Görev haritalarının co-op oyun modu.
 * URL: /Game/Komuta/Maps/M_LIMAN?Mission=10?listen
 * Haritada AKomutaMissionDirector yoksa otomatik oluşturur; görev tamamlanınca
 * herkes birlikte sonraki bölüme geçer.
 */
UCLASS()
class KOMUTA_API AKomutaCoopGameMode : public AGameModeBase
{
	GENERATED_BODY()

public:
	AKomutaCoopGameMode();

	virtual void InitGame(const FString& MapName, const FString& Options, FString& ErrorMessage) override;
	virtual void InitGameState() override;
	virtual void StartPlay() override;

	void NotifySoldierKilled(AKomutaSoldier* Victim, AController* Killer);
	void CompleteMission();
	void FailMission();

	UFUNCTION(BlueprintPure, Category = "Komuta")
	const FKomutaMissionInfo& GetMission() const { return Mission; }

	UPROPERTY(EditDefaultsOnly, Category = "Komuta")
	TSubclassOf<AKomutaMissionDirector> DirectorClass;

	UPROPERTY(EditDefaultsOnly, Category = "Komuta")
	float RespawnDelay = 12.f;

	UPROPERTY(EditDefaultsOnly, Category = "Komuta")
	float NextMissionDelay = 10.f;

	/** Varsayılan görev (URL'de ?Mission= yoksa, ör. editörde doğrudan Play). */
	UPROPERTY(EditDefaultsOnly, Category = "Komuta")
	int32 DefaultMissionIndex = 1;

private:
	void TravelToNextMission();
	void TryRespawn(TWeakObjectPtr<AController> Controller);
	bool AnyPlayerAlive() const;

	FKomutaMissionInfo Mission;
	bool bMissionOver = false;
	FTimerHandle NextMissionTimer;
};
