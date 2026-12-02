#pragma once

#include "CoreMinimal.h"
#include "GenericTeamAgentInterface.h"
#include "KomutaTypes.generated.h"

/** Görev türleri (Missions.json içindeki "Type" alanı ile birebir eşleşir). */
UENUM(BlueprintType)
enum class EKomutaMissionType : uint8
{
	Gizli,
	Baskin,
	Kurtarma,
	Kontrol,
	Savunma,
	Konvoy,
	BuyukOperasyon
};

/** Haritaya yerleştirilen AKomutaSpawnPoint'lerin rolü. */
UENUM(BlueprintType)
enum class EKomutaSpawnRole : uint8
{
	EnemyInterior,    // Bina içindeki düşmanlar
	EnemyExterior,    // Dış devriye / mevziler
	AllyAssault,      // Büyük saldırı ekibinin toplanma noktası
	HeliEntry,        // Helikopterin haritaya giriş noktası (havada)
	HeliLandingZone,  // Halatla iniş / atlama bölgesi
	VehicleSpawn,     // Tank / zırhlı araç başlangıcı
	Objective         // Görev hedefi
};

UENUM(BlueprintType)
enum class EKomutaMissionPhase : uint8
{
	Lobby,
	Briefing,
	InProgress,
	Completed,
	Failed
};

UENUM(BlueprintType)
enum class EKomutaGraphicsPreset : uint8
{
	Performans,
	Yuksek,
	Ultra,
	Sinematik
};

namespace KomutaTeams
{
	static constexpr uint8 Player = 0;  // Oyuncular + dost birlikler + helikopter takviyesi
	static constexpr uint8 Enemy  = 1;

	/** Aktörün takımını döndürür (IGenericTeamAgentInterface veya Pawn/Controller üzerinden). */
	KOMUTA_API uint8 GetTeamOf(const AActor* Actor);
	KOMUTA_API bool AreHostile(const AActor* A, const AActor* B);
}
