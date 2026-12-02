#pragma once

#include "CoreMinimal.h"
#include "Blueprint/UserWidget.h"
#include "KomutaHUDWidget.generated.h"

class UTextBlock;
class UProgressBar;

/** Oyun içi HUD: oda kodu (köşede), görev, kalan düşman, dost birlik, helikopter takviyesi, can, cephane. */
UCLASS(Abstract)
class KOMUTA_API UKomutaHUDWidget : public UUserWidget
{
	GENERATED_BODY()

protected:
	virtual void NativeConstruct() override;
	virtual void NativeTick(const FGeometry& MyGeometry, float InDeltaTime) override;

	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UTextBlock> RoomCodeText;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UTextBlock> MissionText;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UTextBlock> EnemiesText;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UTextBlock> AlliesText;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UTextBlock> ReinforcementText;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UTextBlock> AmmoText;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UProgressBar> HealthBar;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UTextBlock> ResultText;
};
