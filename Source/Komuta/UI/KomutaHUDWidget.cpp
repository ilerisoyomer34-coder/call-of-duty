#include "UI/KomutaHUDWidget.h"
#include "Gameplay/KomutaGameState.h"
#include "Characters/KomutaSoldier.h"
#include "Multiplayer/KomutaRoomCode.h"
#include "Components/ProgressBar.h"
#include "Components/TextBlock.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"

#define LOCTEXT_NAMESPACE "KomutaHUD"

void UKomutaHUDWidget::NativeConstruct()
{
	Super::NativeConstruct();
	if (APlayerController* PC = GetOwningPlayer())
	{
		PC->SetShowMouseCursor(false);
		PC->SetInputMode(FInputModeGameOnly());
	}
}

void UKomutaHUDWidget::NativeTick(const FGeometry& MyGeometry, float InDeltaTime)
{
	Super::NativeTick(MyGeometry, InDeltaTime);

	if (const AKomutaGameState* GS = GetWorld() ? GetWorld()->GetGameState<AKomutaGameState>() : nullptr)
	{
		if (RoomCodeText)
		{
			RoomCodeText->SetText(GS->RoomCode.IsEmpty() ? FText::GetEmpty()
				: FText::Format(LOCTEXT("Room", "ODA {0}"), FText::FromString(UKomutaRoomCode::FormatForDisplay(GS->RoomCode))));
		}
		if (MissionText)
		{
			MissionText->SetText(FText::Format(GS->bSpecialMission ? LOCTEXT("MSpecial", "★ {0}. {1}") : LOCTEXT("M", "{0}. {1}"),
				FText::AsNumber(GS->MissionIndex), FText::FromString(GS->MissionTitle)));
		}
		if (EnemiesText) EnemiesText->SetText(FText::Format(LOCTEXT("Enemies", "Düşman: {0}"), FText::AsNumber(GS->EnemiesRemaining)));
		if (AlliesText) AlliesText->SetText(FText::Format(LOCTEXT("Allies", "Dost birlik: {0}"), FText::AsNumber(GS->AlliesAlive)));
		if (ReinforcementText)
		{
			ReinforcementText->SetText(GS->NextHeliEta >= 0.f
				? FText::Format(LOCTEXT("Heli", "Helikopter takviyesi: {0} sn"), FText::AsNumber(FMath::CeilToInt(GS->NextHeliEta)))
				: FText::GetEmpty());
		}
		if (ResultText)
		{
			ResultText->SetText(GS->Phase == EKomutaMissionPhase::Completed ? LOCTEXT("Win", "GÖREV TAMAMLANDI")
				: GS->Phase == EKomutaMissionPhase::Failed ? LOCTEXT("Fail", "GÖREV BAŞARISIZ") : FText::GetEmpty());
		}
	}

	if (const AKomutaSoldier* Soldier = Cast<AKomutaSoldier>(GetOwningPlayerPawn()))
	{
		if (HealthBar) HealthBar->SetPercent(Soldier->GetHealthPercent());
		if (AmmoText)
		{
			AmmoText->SetText(Soldier->IsReloading() ? LOCTEXT("Reloading", "Şarjör değişiyor...")
				: FText::Format(LOCTEXT("Ammo", "{0} / {1}"), FText::AsNumber(Soldier->GetAmmo()), FText::AsNumber(Soldier->MagazineSize)));
		}
	}
}

#undef LOCTEXT_NAMESPACE
