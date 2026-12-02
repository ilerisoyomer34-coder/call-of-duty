#pragma once

#include "CoreMinimal.h"
#include "Blueprint/UserWidget.h"
#include "Multiplayer/KomutaSessionSubsystem.h"
#include "KomutaMainMenuWidget.generated.h"

class UButton;
class UEditableTextBox;
class UTextBlock;

/**
 * Ana menü: "ODA OLUŞTUR" ve "KODLA KATIL".
 * WBP_MainMenu bu sınıftan türetilir; aşağıdaki isimlerle widget'lar eklenirse otomatik bağlanır.
 */
UCLASS(Abstract)
class KOMUTA_API UKomutaMainMenuWidget : public UUserWidget
{
	GENERATED_BODY()

protected:
	virtual void NativeConstruct() override;
	virtual void NativeDestruct() override;

	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UButton> CreateRoomButton;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UButton> JoinRoomButton;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UEditableTextBox> CodeInput;
	UPROPERTY(meta = (BindWidgetOptional)) TObjectPtr<UTextBlock> StatusText;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Komuta") int32 MaxPlayers = 4;

	UFUNCTION() void HandleCreateClicked();
	UFUNCTION() void HandleJoinClicked();
	UFUNCTION() void HandleRoomCreated(EKomutaRoomResult Result, const FString& RoomCode);
	UFUNCTION() void HandleRoomJoined(EKomutaRoomResult Result, const FString& RoomCode);

	UFUNCTION(BlueprintCallable, Category = "Komuta") void SetStatus(const FText& Text);
	UFUNCTION(BlueprintPure, Category = "Komuta") static FText DescribeResult(EKomutaRoomResult Result);

private:
	UKomutaSessionSubsystem* GetSessions() const;
};
