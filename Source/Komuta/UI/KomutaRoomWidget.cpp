#include "UI/KomutaRoomWidget.h"
#include "Gameplay/KomutaGameState.h"
#include "Gameplay/KomutaPlayerController.h"
#include "Campaign/KomutaCampaignSubsystem.h"
#include "Multiplayer/KomutaRoomCode.h"
#include "Multiplayer/KomutaSessionSubsystem.h"
#include "Components/Button.h"
#include "Components/TextBlock.h"
#include "Components/VerticalBox.h"
#include "Blueprint/WidgetTree.h"
#include "Engine/GameInstance.h"
#include "Engine/World.h"
#include "GameFramework/PlayerState.h"

#define LOCTEXT_NAMESPACE "KomutaRoom"

void UKomutaRoomWidget::NativeConstruct()
{
	Super::NativeConstruct();
	if (CopyCodeButton) CopyCodeButton->OnClicked.AddDynamic(this, &ThisClass::HandleCopy);
	if (PrevMissionButton) PrevMissionButton->OnClicked.AddDynamic(this, &ThisClass::HandlePrev);
	if (NextMissionButton) NextMissionButton->OnClicked.AddDynamic(this, &ThisClass::HandleNext);
	if (StartButton) StartButton->OnClicked.AddDynamic(this, &ThisClass::HandleStart);
	if (LeaveButton) LeaveButton->OnClicked.AddDynamic(this, &ThisClass::HandleLeave);

	const ESlateVisibility HostOnly = IsHost() ? ESlateVisibility::Visible : ESlateVisibility::Collapsed;
	if (StartButton) StartButton->SetVisibility(HostOnly);
	if (PrevMissionButton) PrevMissionButton->SetVisibility(HostOnly);
	if (NextMissionButton) NextMissionButton->SetVisibility(HostOnly);

	if (APlayerController* PC = GetOwningPlayer())
	{
		PC->SetShowMouseCursor(true);
		PC->SetInputMode(FInputModeUIOnly());
	}
}

AKomutaGameState* UKomutaRoomWidget::GetKomutaGameState() const
{
	return GetWorld() ? GetWorld()->GetGameState<AKomutaGameState>() : nullptr;
}

bool UKomutaRoomWidget::IsHost() const
{
	const APlayerController* PC = GetOwningPlayer();
	return PC && PC->GetNetMode() != NM_Client;
}

void UKomutaRoomWidget::NativeTick(const FGeometry& MyGeometry, float InDeltaTime)
{
	Super::NativeTick(MyGeometry, InDeltaTime);
	const AKomutaGameState* GS = GetKomutaGameState();
	if (!GS)
	{
		return;
	}
	if (RoomCodeText)
	{
		RoomCodeText->SetText(FText::FromString(UKomutaRoomCode::FormatForDisplay(GS->RoomCode)));
	}
	if (GS->PlayerArray.Num() != LastPlayerCount)
	{
		RefreshPlayers();
	}
	if (GS->SelectedMission != LastMission)
	{
		LastMission = GS->SelectedMission;
		const UKomutaCampaignSubsystem* Campaign = GetGameInstance()->GetSubsystem<UKomutaCampaignSubsystem>();
		FKomutaMissionInfo Mission;
		FKomutaMapInfo Map;
		if (Campaign && Campaign->GetMission(LastMission, Mission))
		{
			Campaign->GetMap(Mission.MapId, Map);
			if (MissionText)
			{
				MissionText->SetText(FText::Format(
					Mission.bIsSpecial ? LOCTEXT("MissionSpecial", "BÖLÜM {0} ★ ÖZEL OPERASYON: {1}") : LOCTEXT("Mission", "BÖLÜM {0}: {1}"),
					FText::AsNumber(Mission.Index), FText::FromString(Mission.Title)));
			}
			if (MissionDetailText)
			{
				MissionDetailText->SetText(FText::Format(LOCTEXT("Detail", "{0} — {1}\n{2}\nDüşman: {3}  ·  Dost birlik: {4}  ·  Helikopter dalgası: {5}"),
					FText::FromString(Map.DisplayName), FText::FromString(Map.TimeOfDay + TEXT(", ") + Map.Weather),
					FText::FromString(Mission.Briefing), FText::AsNumber(Mission.EnemyCount),
					FText::AsNumber(Mission.AllyAssaultCount), FText::AsNumber(Mission.HeliWaves)));
			}
		}
	}
}

void UKomutaRoomWidget::RefreshPlayers()
{
	const AKomutaGameState* GS = GetKomutaGameState();
	if (!GS || !PlayerList)
	{
		return;
	}
	LastPlayerCount = GS->PlayerArray.Num();
	PlayerList->ClearChildren();
	for (int32 i = 0; i < GS->PlayerArray.Num(); ++i)
	{
		const APlayerState* PS = GS->PlayerArray[i];
		UTextBlock* Line = WidgetTree->ConstructWidget<UTextBlock>(UTextBlock::StaticClass());
		Line->SetText(FText::Format(LOCTEXT("PlayerLine", "{0}. {1}{2}"), FText::AsNumber(i + 1),
			FText::FromString(PS ? PS->GetPlayerName() : TEXT("?")),
			i == 0 ? LOCTEXT("HostTag", "  (Komutan)") : FText::GetEmpty()));
		PlayerList->AddChild(Line);
	}
}

void UKomutaRoomWidget::SelectRelative(int32 Delta)
{
	const AKomutaGameState* GS = GetKomutaGameState();
	const UKomutaCampaignSubsystem* Campaign = GetGameInstance()->GetSubsystem<UKomutaCampaignSubsystem>();
	AKomutaPlayerController* PC = Cast<AKomutaPlayerController>(GetOwningPlayer());
	if (!GS || !Campaign || !PC)
	{
		return;
	}
	const int32 Count = FMath::Max(1, Campaign->GetMissionCount());
	int32 Next = GS->SelectedMission;
	// Sadece açılmış bölümler arasında gez.
	for (int32 Step = 0; Step < Count; ++Step)
	{
		Next = (Next - 1 + Delta + Count) % Count + 1;
		if (Campaign->IsMissionUnlocked(Next))
		{
			break;
		}
	}
	PC->ServerSelectMission(Next);
}

void UKomutaRoomWidget::HandlePrev() { SelectRelative(-1); }
void UKomutaRoomWidget::HandleNext() { SelectRelative(+1); }

void UKomutaRoomWidget::HandleCopy()
{
	if (const AKomutaGameState* GS = GetKomutaGameState())
	{
		UKomutaRoomCode::CopyToClipboard(GS->RoomCode);
	}
}

void UKomutaRoomWidget::HandleStart()
{
	if (AKomutaPlayerController* PC = Cast<AKomutaPlayerController>(GetOwningPlayer()))
	{
		PC->ServerStartSelectedMission();
	}
}

void UKomutaRoomWidget::HandleLeave()
{
	if (UKomutaSessionSubsystem* Sessions = GetGameInstance()->GetSubsystem<UKomutaSessionSubsystem>())
	{
		Sessions->LeaveRoom();
	}
}

#undef LOCTEXT_NAMESPACE
