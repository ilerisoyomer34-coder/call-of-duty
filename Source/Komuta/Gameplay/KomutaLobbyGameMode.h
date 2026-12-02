#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "KomutaLobbyGameMode.generated.h"

/**
 * M_Lobby haritasının oyun modu. Oda kodu GameState'e yazılır ve odadaki herkesin
 * ekranında büyükçe görünür; host bölüm seçip "Başlat"a basınca herkes birlikte geçer.
 */
UCLASS()
class KOMUTA_API AKomutaLobbyGameMode : public AGameModeBase
{
	GENERATED_BODY()

public:
	AKomutaLobbyGameMode();
	virtual void InitGameState() override;
	virtual void PostLogin(APlayerController* NewPlayer) override;
};
