#include "Gameplay/KomutaGameState.h"
#include "Net/UnrealNetwork.h"

void AKomutaGameState::GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const
{
	Super::GetLifetimeReplicatedProps(OutLifetimeProps);
	DOREPLIFETIME(AKomutaGameState, RoomCode);
	DOREPLIFETIME(AKomutaGameState, MissionIndex);
	DOREPLIFETIME(AKomutaGameState, MissionTitle);
	DOREPLIFETIME(AKomutaGameState, bSpecialMission);
	DOREPLIFETIME(AKomutaGameState, Phase);
	DOREPLIFETIME(AKomutaGameState, EnemiesRemaining);
	DOREPLIFETIME(AKomutaGameState, AlliesAlive);
	DOREPLIFETIME(AKomutaGameState, HeliWavesRemaining);
	DOREPLIFETIME(AKomutaGameState, NextHeliEta);
	DOREPLIFETIME(AKomutaGameState, SelectedMission);
}
