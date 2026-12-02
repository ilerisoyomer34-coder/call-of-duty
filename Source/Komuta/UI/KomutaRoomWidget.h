#pragma once

#include "CoreMinimal.h"
#include "Blueprint/UserWidget.h"
#include "KomutaRoomWidget.generated.h"

class UButton;
class UTextBlock;
class UVerticalBox;
class AKomutaGameState;

/**
 * Lobi (oda) ekranı: büyük oda kodu + "Kopyala", odadaki oyuncular,
 * bölüm seçimi (sadece host), "Başlat" (sadece host) ve "Ayrıl".
 */
UCLASS(Abstract)
class KOMUTA_API UKomutaRoomWidget : public UUserWidget
{
	GENERATED_BODY()

protected:
	virtual void NativeConstruct() override;
	virtual void NativeTick(const FGeometry& MyGeometry, float InDeltaTime) override;

	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UTextBlock> RoomCodeText;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UButton> CopyCodeButton;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UVerticalBox> PlayerList;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UTextBlock> MissionText;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UTextBlock> MissionDetailText;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UButton> PrevMissionButton;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UButton> NextMissionButton;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UButton> StartButton;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UButton> LeaveButton;

	UFUNCTION() void HandleCopy();
	UFUNCTION() void HandlePrev();
	UFUNCTION() void HandleNext();
	UFUNCTION() void HandleStart();
	UFUNCTION() void HandleLeave();

	UFUNCTION(BlueprintPure, Category = "Komuta") bool IsHost() const;

private:
	AKomutaGameState* GetKomutaGameState() const;
	void SelectRelative(int32 Delta);
	void RefreshPlayers();

	int32 LastPlayerCount = -1;
	int32 LastMission = -1;
};
