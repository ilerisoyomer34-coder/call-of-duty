#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "Campaign/KomutaMissionTypes.h"
#include "KomutaMissionDirector.generated.h"

class AKomutaSoldier;
class AKomutaSpawnPoint;
class AKomutaReinforcementHelicopter;

/**
 * Görevi sahnede kurar ve yönetir (sadece sunucuda çalışır):
 *  - Bina içine ve dışına düşman askerleri yerleştirir, ölenlerin yerine içeriden yenilerini çıkarır,
 *  - Oyuncularla birlikte saldıran büyük dost ekibini toplar ve hedefe sürer,
 *  - Zamanlanmış helikopter dalgaları gönderir: askerler halatla iner ve saldırıya katılır,
 *  - Özel operasyonlarda tank/zırhlı araç ve elit düşmanlar ekler,
 *  - Tüm düşmanlar temizlenince görevi tamamlar.
 * Haritada AKomutaSpawnPoint yoksa NavMesh üzerinde otomatik konum seçer.
 */
UCLASS(Blueprintable)
class KOMUTA_API AKomutaMissionDirector : public AActor
{
	GENERATED_BODY()

public:
	AKomutaMissionDirector();

	void StartMission(const FKomutaMissionInfo& InMission);
	void NotifySoldierKilled(AKomutaSoldier* Victim, AController* Killer);

	/** Helikopter her halat inişinde çağırır: takviye askeri oluşturur ve saldırıya katar. */
	AKomutaSoldier* SpawnReinforcement(const FTransform& Transform);

	UFUNCTION(BlueprintPure, Category = "Komuta")
	FVector GetObjectiveLocation() const { return ObjectiveLocation; }

	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Siniflar") TSubclassOf<AKomutaSoldier> EnemySoldierClass;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Siniflar") TSubclassOf<AKomutaSoldier> EliteEnemyClass;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Siniflar") TSubclassOf<AKomutaSoldier> AllySoldierClass;
	/** Helikopterden inen askerler (ör. Bordo Bereliler görünümü). Boşsa AllySoldierClass. */
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Siniflar") TSubclassOf<AKomutaSoldier> HeliTrooperClass;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Siniflar") TSubclassOf<AKomutaReinforcementHelicopter> HelicopterClass;
	/** Missions.json ArmorUnits anahtarı -> Blueprint sınıfı (ör. ANA_MUHAREBE_TANKI -> BP_Tank). */
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Siniflar") TMap<FName, TSubclassOf<AActor>> ArmorClasses;

	/** Performans için sahnede aynı anda bulunabilecek en fazla düşman. */
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Ayar") int32 MaxSimultaneousEnemies = 45;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Ayar") int32 MaxSimultaneousAllies = 40;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Ayar") float EliteHealthMultiplier = 3.f;
	/** Oyuncu sayısı arttıkça düşman sayısı çarpanı (oyuncu başına). */
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Ayar") float EnemiesPerExtraPlayer = 0.25f;
	/** Spawn noktası yoksa hedef etrafında kullanılacak yarıçap. */
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Ayar") float FallbackRadius = 5000.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Ayar") float HeliEntryDistance = 25000.f;
	UPROPERTY(EditDefaultsOnly, Category = "Komuta|Ayar") float HeliEntryAltitude = 4000.f;

	UFUNCTION(BlueprintImplementableEvent, Category = "Komuta") void OnHeliWaveLaunched(int32 WaveNumber);
	UFUNCTION(BlueprintImplementableEvent, Category = "Komuta") void OnMissionStarted(const FKomutaMissionInfo& Info);

protected:
	virtual void Tick(float DeltaSeconds) override;

private:
	void BeginSpawning();
	void GatherSpawnPoints();
	bool PickTransform(EKomutaSpawnRole Role, FTransform& OutTransform);
	bool RandomNavPoint(const FVector& Origin, float Radius, FVector& OutLocation) const;
	AKomutaSoldier* SpawnSoldier(TSubclassOf<AKomutaSoldier> Class, const FTransform& Transform, uint8 Team);

	void SpawnEnemy(bool bInterior, bool bElite);
	void SpawnInitialEnemies();
	void SpawnAllyAssault();
	void SpawnArmor();
	void LaunchHeliWave();
	void UpdateGameState();
	void CheckCompletion();
	int32 CountPlayers() const;

	UPROPERTY() TArray<TObjectPtr<AKomutaSpawnPoint>> SpawnPoints;
	TMap<EKomutaSpawnRole, int32> RoundRobin;

	FKomutaMissionInfo Mission;
	FVector ObjectiveLocation = FVector::ZeroVector;
	bool bStarted = false;
	int32 EnemiesAlive = 0;
	int32 EnemyReserve = 0;
	int32 InteriorReserve = 0;
	int32 AlliesAlive = 0;
	int32 HeliWavesLaunched = 0;
	FTimerHandle HeliTimer;
	FTimerHandle BeginTimer;
	FVector AllyStagingLocation = FVector::ZeroVector;
};
