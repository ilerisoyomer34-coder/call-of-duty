#include "UI/KomutaMainMenuWidget.h"
#include "Multiplayer/KomutaRoomCode.h"
#include "Components/Button.h"
#include "Components/EditableTextBox.h"
#include "Components/TextBlock.h"
#include "GameFramework/PlayerController.h"
#include "Engine/GameInstance.h"

#define LOCTEXT_NAMESPACE "KomutaMenu"

UKomutaSessionSubsystem* UKomutaMainMenuWidget::GetSessions() const
{
	return GetGameInstance() ? GetGameInstance()->GetSubsystem<UKomutaSessionSubsystem>() : nullptr;
}

void UKomutaMainMenuWidget::NativeConstruct()
{
	Super::NativeConstruct();
	if (CreateRoomButton) CreateRoomButton->OnClicked.AddDynamic(this, &ThisClass::HandleCreateClicked);
	if (JoinRoomButton) JoinRoomButton->OnClicked.AddDynamic(this, &ThisClass::HandleJoinClicked);
	if (CodeInput) CodeInput->SetHintText(LOCTEXT("CodeHint", "6 haneli oda kodu"));
	if (UKomutaSessionSubsystem* Sessions = GetSessions())
	{
		Sessions->OnRoomCreated.AddDynamic(this, &ThisClass::HandleRoomCreated);
		Sessions->OnRoomJoined.AddDynamic(this, &ThisClass::HandleRoomJoined);
	}
	if (APlayerController* PC = GetOwningPlayer())
	{
		PC->SetShowMouseCursor(true);
		PC->SetInputMode(FInputModeUIOnly());
	}
}

void UKomutaMainMenuWidget::NativeDestruct()
{
	if (UKomutaSessionSubsystem* Sessions = GetSessions())
	{
		Sessions->OnRoomCreated.RemoveAll(this);
		Sessions->OnRoomJoined.RemoveAll(this);
	}
	Super::NativeDestruct();
}

void UKomutaMainMenuWidget::SetStatus(const FText& Text)
{
	if (StatusText)
	{
		StatusText->SetText(Text);
	}
}

void UKomutaMainMenuWidget::HandleCreateClicked()
{
	if (UKomutaSessionSubsystem* Sessions = GetSessions(); Sessions && !Sessions->IsBusy())
	{
		SetStatus(LOCTEXT("Creating", "Oda kuruluyor..."));
		Sessions->CreateRoom(MaxPlayers);
	}
}

void UKomutaMainMenuWidget::HandleJoinClicked()
{
	UKomutaSessionSubsystem* Sessions = GetSessions();
	if (!Sessions || Sessions->IsBusy())
	{
		return;
	}
	FString Code;
	if (!CodeInput || !UKomutaRoomCode::NormalizeRoomCode(CodeInput->GetText().ToString(), Code))
	{
		SetStatus(DescribeResult(EKomutaRoomResult::InvalidCode));
		return;
	}
	SetStatus(FText::Format(LOCTEXT("Searching", "{0} kodlu oda aranıyor..."), FText::FromString(UKomutaRoomCode::FormatForDisplay(Code))));
	Sessions->JoinRoomByCode(Code);
}

void UKomutaMainMenuWidget::HandleRoomCreated(EKomutaRoomResult Result, const FString& RoomCode)
{
	SetStatus(Result == EKomutaRoomResult::Success
		? FText::Format(LOCTEXT("Created", "Oda kodu: {0} — lobi açılıyor..."), FText::FromString(UKomutaRoomCode::FormatForDisplay(RoomCode)))
		: DescribeResult(Result));
}

void UKomutaMainMenuWidget::HandleRoomJoined(EKomutaRoomResult Result, const FString& RoomCode)
{
	SetStatus(Result == EKomutaRoomResult::Success ? LOCTEXT("Joining", "Odaya bağlanılıyor...") : DescribeResult(Result));
}

FText UKomutaMainMenuWidget::DescribeResult(EKomutaRoomResult Result)
{
	switch (Result)
	{
	case EKomutaRoomResult::Success:           return LOCTEXT("Ok", "Tamam");
	case EKomutaRoomResult::NoOnlineSubsystem: return LOCTEXT("NoOss", "Çevrimiçi servis yok. Steam açık mı?");
	case EKomutaRoomResult::InvalidCode:       return LOCTEXT("Invalid", "Kod 6 haneli bir sayı olmalı.");
	case EKomutaRoomResult::RoomNotFound:      return LOCTEXT("NotFound", "Bu koda sahip oda bulunamadı.");
	case EKomutaRoomResult::RoomFull:          return LOCTEXT("Full", "Oda dolu.");
	case EKomutaRoomResult::CreateFailed:      return LOCTEXT("CreateFail", "Oda kurulamadı, tekrar deneyin.");
	case EKomutaRoomResult::JoinFailed:        return LOCTEXT("JoinFail", "Odaya katılınamadı.");
	}
	return FText::GetEmpty();
}

#undef LOCTEXT_NAMESPACE
