#include "Gameplay/KomutaPlayerController.h"
#include "Gameplay/KomutaGameState.h"
#include "Campaign/KomutaCampaignSubsystem.h"
#include "Multiplayer/KomutaSessionSubsystem.h"
#include "Blueprint/UserWidget.h"
#include "Engine/GameInstance.h"
#include "Engine/World.h"

void AKomutaPlayerController::BeginPlay()
{
	Super::BeginPlay();
	if (IsLocalController() && ScreenWidgetClass)
	{
		ScreenWidget = CreateWidget<UUserWidget>(this, ScreenWidgetClass);
		if (ScreenWidget)
		{
			ScreenWidget->AddToViewport();
		}
	}
}

void AKomutaPlayerController::ClientMissionCompleted_Implementation(int32 MissionIndex, bool bSpecial)
{
	if (UKomutaCampaignSubsystem* Campaign = GetGameInstance()->GetSubsystem<UKomutaCampaignSubsystem>())
	{
		Campaign->MarkMissionCompleted(MissionIndex);
	}
	OnMissionResult(true, MissionIndex, bSpecial);
}

void AKomutaPlayerController::ClientMissionFailed_Implementation(int32 MissionIndex)
{
	OnMissionResult(false, MissionIndex, false);
}

bool AKomutaPlayerController::IsHostController() const
{
	// Listen server'da host, sunucu üzerindeki yerel denetleyicidir.
	return IsLocalController() && GetNetMode() != NM_Client;
}

void AKomutaPlayerController::ServerSelectMission_Implementation(int32 MissionIndex)
{
	if (!IsHostController())
	{
		return;
	}
	const UKomutaCampaignSubsystem* Campaign = GetGameInstance()->GetSubsystem<UKomutaCampaignSubsystem>();
	if (AKomutaGameState* GS = GetWorld()->GetGameState<AKomutaGameState>())
	{
		GS->SelectedMission = FMath::Clamp(MissionIndex, 1, Campaign ? FMath::Max(1, Campaign->GetMissionCount()) : 60);
	}
}

void AKomutaPlayerController::ServerStartSelectedMission_Implementation()
{
	if (!IsHostController())
	{
		return;
	}
	const AKomutaGameState* GS = GetWorld()->GetGameState<AKomutaGameState>();
	if (UKomutaSessionSubsystem* Sessions = GetGameInstance()->GetSubsystem<UKomutaSessionSubsystem>())
	{
		Sessions->StartMission(GS ? GS->SelectedMission : 1);
	}
}
