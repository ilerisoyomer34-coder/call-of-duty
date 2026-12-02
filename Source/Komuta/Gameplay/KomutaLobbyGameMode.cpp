#include "Gameplay/KomutaLobbyGameMode.h"
#include "Gameplay/KomutaGameState.h"
#include "Gameplay/KomutaPlayerController.h"
#include "Multiplayer/KomutaSessionSubsystem.h"
#include "Engine/GameInstance.h"
#include "GameFramework/PlayerState.h"
#include "Komuta.h"

AKomutaLobbyGameMode::AKomutaLobbyGameMode()
{
	GameStateClass = AKomutaGameState::StaticClass();
	PlayerControllerClass = AKomutaPlayerController::StaticClass();
	bUseSeamlessTravel = true;
}

void AKomutaLobbyGameMode::InitGameState()
{
	Super::InitGameState();
	if (AKomutaGameState* GS = GetGameState<AKomutaGameState>())
	{
		GS->Phase = EKomutaMissionPhase::Lobby;
		if (const UKomutaSessionSubsystem* Sessions = GetGameInstance()->GetSubsystem<UKomutaSessionSubsystem>())
		{
			GS->RoomCode = Sessions->GetRoomCode();
		}
	}
}

void AKomutaLobbyGameMode::PostLogin(APlayerController* NewPlayer)
{
	Super::PostLogin(NewPlayer);
	UE_LOG(LogKomuta, Log, TEXT("Lobiye katildi: %s (toplam %d)"),
		NewPlayer && NewPlayer->PlayerState ? *NewPlayer->PlayerState->GetPlayerName() : TEXT("?"),
		GameState ? GameState->PlayerArray.Num() : 0);
}
