#include "Multiplayer/KomutaSessionSubsystem.h"
#include "Multiplayer/KomutaRoomCode.h"
#include "Campaign/KomutaCampaignSubsystem.h"
#include "Komuta.h"
#include "Engine/Engine.h"
#include "Engine/GameInstance.h"
#include "Engine/LocalPlayer.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Kismet/GameplayStatics.h"
#include "OnlineSessionSettings.h"
#include "OnlineSubsystem.h"
#include "OnlineSubsystemUtils.h"
#include "Online/OnlineSessionNames.h"

const FName UKomutaSessionSubsystem::RoomCodeKey(TEXT("ROOMCODE"));
const FName UKomutaSessionSubsystem::MissionKey(TEXT("KOMUTA_MISSION"));

namespace
{
	constexpr int32 MaxCodeAttempts = 4;
}

void UKomutaSessionSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
	Super::Initialize(Collection);
	if (GEngine)
	{
		NetFailHandle = GEngine->OnNetworkFailure().AddUObject(this, &ThisClass::HandleNetworkFailure);
		TravelFailHandle = GEngine->OnTravelFailure().AddUObject(this, &ThisClass::HandleTravelFailure);
	}
}

void UKomutaSessionSubsystem::Deinitialize()
{
	if (GEngine)
	{
		GEngine->OnNetworkFailure().Remove(NetFailHandle);
		GEngine->OnTravelFailure().Remove(TravelFailHandle);
	}
	if (IOnlineSessionPtr Sessions = GetSessions())
	{
		Sessions->ClearOnCreateSessionCompleteDelegate_Handle(CreateHandle);
		Sessions->ClearOnFindSessionsCompleteDelegate_Handle(FindHandle);
		Sessions->ClearOnJoinSessionCompleteDelegate_Handle(JoinHandle);
		Sessions->ClearOnDestroySessionCompleteDelegate_Handle(DestroyHandle);
	}
	Super::Deinitialize();
}

IOnlineSessionPtr UKomutaSessionSubsystem::GetSessions() const
{
	return Online::GetSessionInterface(GetWorld());
}

FUniqueNetIdPtr UKomutaSessionSubsystem::GetLocalUserId() const
{
	const ULocalPlayer* LP = GetGameInstance() ? GetGameInstance()->GetFirstGamePlayer() : nullptr;
	return LP ? LP->GetPreferredUniqueNetId().GetUniqueNetId() : nullptr;
}

bool UKomutaSessionSubsystem::IsLan() const
{
	const IOnlineSubsystem* OSS = Online::GetSubsystem(GetWorld());
	return !OSS || OSS->GetSubsystemName() == NULL_SUBSYSTEM;
}

// ---------------------------------------------------------------------------
// Oda kurma
// ---------------------------------------------------------------------------

void UKomutaSessionSubsystem::CreateRoom(int32 MaxPlayers)
{
	IOnlineSessionPtr Sessions = GetSessions();
	if (!Sessions.IsValid())
	{
		OnRoomCreated.Broadcast(EKomutaRoomResult::NoOnlineSubsystem, FString());
		return;
	}
	if (IsBusy())
	{
		return;
	}

	PendingMaxPlayers = FMath::Clamp(MaxPlayers, 2, 8);
	CodeAttempts = 0;

	if (Sessions->GetNamedSession(NAME_GameSession))
	{
		DestroyThen(EAfterDestroy::Create);
		return;
	}
	BeginCreate();
}

void UKomutaSessionSubsystem::BeginCreate()
{
	++CodeAttempts;
	CandidateCode = UKomutaRoomCode::GenerateRoomCode();
	Pending = EPendingOp::CheckCodeFree;
	SearchForCode(CandidateCode); // Aynı kodla açık bir oda var mı?
}

void UKomutaSessionSubsystem::CreateSessionWithCode(const FString& Code)
{
	IOnlineSessionPtr Sessions = GetSessions();
	if (!Sessions.IsValid())
	{
		Pending = EPendingOp::None;
		OnRoomCreated.Broadcast(EKomutaRoomResult::NoOnlineSubsystem, FString());
		return;
	}

	FOnlineSessionSettings Settings;
	Settings.bIsLANMatch = IsLan();
	Settings.NumPublicConnections = PendingMaxPlayers;
	Settings.NumPrivateConnections = 0;
	Settings.bShouldAdvertise = true;
	Settings.bAllowJoinInProgress = true;   // Görev sırasında da kodla katılınabilir
	Settings.bAllowInvites = true;
	Settings.bUsesPresence = true;
	Settings.bAllowJoinViaPresence = true;
	Settings.bUseLobbiesIfAvailable = true;
	Settings.Set(RoomCodeKey, Code, EOnlineDataAdvertisementType::ViaOnlineServiceAndPing);
	Settings.Set(MissionKey, 0, EOnlineDataAdvertisementType::ViaOnlineServiceAndPing);
	Settings.Set(SETTING_MAPNAME, LobbyMapPath, EOnlineDataAdvertisementType::ViaOnlineServiceAndPing);

	CandidateCode = Code;
	Pending = EPendingOp::Create;
	CreateHandle = Sessions->AddOnCreateSessionCompleteDelegate_Handle(
		FOnCreateSessionCompleteDelegate::CreateUObject(this, &ThisClass::HandleCreateComplete));

	const FUniqueNetIdPtr UserId = GetLocalUserId();
	const bool bStarted = UserId.IsValid()
		? Sessions->CreateSession(*UserId, NAME_GameSession, Settings)
		: Sessions->CreateSession(0, NAME_GameSession, Settings);

	if (!bStarted)
	{
		Sessions->ClearOnCreateSessionCompleteDelegate_Handle(CreateHandle);
		Pending = EPendingOp::None;
		OnRoomCreated.Broadcast(EKomutaRoomResult::CreateFailed, FString());
	}
}

void UKomutaSessionSubsystem::HandleCreateComplete(FName SessionName, bool bWasSuccessful)
{
	if (IOnlineSessionPtr Sessions = GetSessions())
	{
		Sessions->ClearOnCreateSessionCompleteDelegate_Handle(CreateHandle);
	}
	Pending = EPendingOp::None;

	if (!bWasSuccessful)
	{
		UE_LOG(LogKomuta, Warning, TEXT("Oda olusturulamadi."));
		OnRoomCreated.Broadcast(EKomutaRoomResult::CreateFailed, FString());
		return;
	}

	CurrentRoomCode = CandidateCode;
	bIsHost = true;
	UE_LOG(LogKomuta, Log, TEXT("Oda kuruldu. Kod: %s"), *CurrentRoomCode);
	OnRoomCreated.Broadcast(EKomutaRoomResult::Success, CurrentRoomCode);

	// Lobi haritasını listen server olarak aç; kod lobide ve oyun içi HUD'da görünür.
	if (UWorld* World = GetWorld())
	{
		World->ServerTravel(LobbyMapPath + TEXT("?listen"), true);
	}
}

// ---------------------------------------------------------------------------
// Kodla katılma
// ---------------------------------------------------------------------------

void UKomutaSessionSubsystem::JoinRoomByCode(const FString& Code)
{
	FString Normalized;
	if (!UKomutaRoomCode::NormalizeRoomCode(Code, Normalized))
	{
		OnRoomJoined.Broadcast(EKomutaRoomResult::InvalidCode, Code);
		return;
	}
	IOnlineSessionPtr Sessions = GetSessions();
	if (!Sessions.IsValid())
	{
		OnRoomJoined.Broadcast(EKomutaRoomResult::NoOnlineSubsystem, Normalized);
		return;
	}
	if (IsBusy())
	{
		return;
	}

	CandidateCode = Normalized;
	if (Sessions->GetNamedSession(NAME_GameSession))
	{
		DestroyThen(EAfterDestroy::Join);
		return;
	}
	Pending = EPendingOp::FindForJoin;
	SearchForCode(CandidateCode);
}

void UKomutaSessionSubsystem::SearchForCode(const FString& Code)
{
	IOnlineSessionPtr Sessions = GetSessions();
	check(Sessions.IsValid());

	SessionSearch = MakeShared<FOnlineSessionSearch>();
	SessionSearch->bIsLanQuery = IsLan();
	SessionSearch->MaxSearchResults = 200;
	SessionSearch->QuerySettings.Set(SEARCH_LOBBIES, true, EOnlineComparisonOp::Equals);
	// Steam bu filtreyi sunucu tarafında uygular; LAN'da sonuçlar ayrıca istemcide süzülür.
	SessionSearch->QuerySettings.Set(RoomCodeKey, Code, EOnlineComparisonOp::Equals);

	FindHandle = Sessions->AddOnFindSessionsCompleteDelegate_Handle(
		FOnFindSessionsCompleteDelegate::CreateUObject(this, &ThisClass::HandleFindComplete));

	const FUniqueNetIdPtr UserId = GetLocalUserId();
	const bool bStarted = UserId.IsValid()
		? Sessions->FindSessions(*UserId, SessionSearch.ToSharedRef())
		: Sessions->FindSessions(0, SessionSearch.ToSharedRef());

	if (!bStarted)
	{
		Sessions->ClearOnFindSessionsCompleteDelegate_Handle(FindHandle);
		HandleFindComplete(false);
	}
}

const FOnlineSessionSearchResult* UKomutaSessionSubsystem::FindResultWithCode(const FString& Code) const
{
	if (!SessionSearch.IsValid())
	{
		return nullptr;
	}
	for (const FOnlineSessionSearchResult& Result : SessionSearch->SearchResults)
	{
		FString ResultCode;
		if (Result.IsValid() && Result.Session.SessionSettings.Get(RoomCodeKey, ResultCode) && ResultCode == Code)
		{
			return &Result;
		}
	}
	return nullptr;
}

void UKomutaSessionSubsystem::HandleFindComplete(bool bWasSuccessful)
{
	IOnlineSessionPtr Sessions = GetSessions();
	if (Sessions.IsValid())
	{
		Sessions->ClearOnFindSessionsCompleteDelegate_Handle(FindHandle);
	}

	const FOnlineSessionSearchResult* Match = bWasSuccessful ? FindResultWithCode(CandidateCode) : nullptr;

	if (Pending == EPendingOp::CheckCodeFree)
	{
		// Kod doluysa yenisini dene; arama başarısızsa (ör. çevrimdışı LAN) yine de kur.
		if (Match && CodeAttempts < MaxCodeAttempts)
		{
			BeginCreate();
		}
		else
		{
			CreateSessionWithCode(CandidateCode);
		}
		return;
	}

	if (Pending != EPendingOp::FindForJoin)
	{
		return;
	}

	if (!Match)
	{
		Pending = EPendingOp::None;
		OnRoomJoined.Broadcast(EKomutaRoomResult::RoomNotFound, CandidateCode);
		return;
	}
	if (Match->Session.NumOpenPublicConnections <= 0)
	{
		Pending = EPendingOp::None;
		OnRoomJoined.Broadcast(EKomutaRoomResult::RoomFull, CandidateCode);
		return;
	}

	Pending = EPendingOp::Join;
	JoinHandle = Sessions->AddOnJoinSessionCompleteDelegate_Handle(
		FOnJoinSessionCompleteDelegate::CreateUObject(this, &ThisClass::HandleJoinComplete));

	const FUniqueNetIdPtr UserId = GetLocalUserId();
	const bool bStarted = UserId.IsValid()
		? Sessions->JoinSession(*UserId, NAME_GameSession, *Match)
		: Sessions->JoinSession(0, NAME_GameSession, *Match);
	if (!bStarted)
	{
		Sessions->ClearOnJoinSessionCompleteDelegate_Handle(JoinHandle);
		Pending = EPendingOp::None;
		OnRoomJoined.Broadcast(EKomutaRoomResult::JoinFailed, CandidateCode);
	}
}

void UKomutaSessionSubsystem::HandleJoinComplete(FName SessionName, EOnJoinSessionCompleteResult::Type Result)
{
	IOnlineSessionPtr Sessions = GetSessions();
	if (Sessions.IsValid())
	{
		Sessions->ClearOnJoinSessionCompleteDelegate_Handle(JoinHandle);
	}
	Pending = EPendingOp::None;

	if (Result != EOnJoinSessionCompleteResult::Success)
	{
		const EKomutaRoomResult Mapped =
			Result == EOnJoinSessionCompleteResult::SessionIsFull ? EKomutaRoomResult::RoomFull :
			Result == EOnJoinSessionCompleteResult::SessionDoesNotExist ? EKomutaRoomResult::RoomNotFound :
			EKomutaRoomResult::JoinFailed;
		OnRoomJoined.Broadcast(Mapped, CandidateCode);
		return;
	}

	FString ConnectString;
	APlayerController* PC = GetGameInstance() ? GetGameInstance()->GetFirstLocalPlayerController() : nullptr;
	if (!Sessions.IsValid() || !PC || !Sessions->GetResolvedConnectString(SessionName, ConnectString))
	{
		OnRoomJoined.Broadcast(EKomutaRoomResult::JoinFailed, CandidateCode);
		return;
	}

	CurrentRoomCode = CandidateCode;
	bIsHost = false;
	UE_LOG(LogKomuta, Log, TEXT("Odaya katiliniyor: %s -> %s"), *CurrentRoomCode, *ConnectString);
	OnRoomJoined.Broadcast(EKomutaRoomResult::Success, CurrentRoomCode);
	PC->ClientTravel(ConnectString, TRAVEL_Absolute);
}

// ---------------------------------------------------------------------------
// Bölüm başlatma / ayrılma
// ---------------------------------------------------------------------------

bool UKomutaSessionSubsystem::StartMission(int32 MissionIndex)
{
	UWorld* World = GetWorld();
	if (!World || World->GetNetMode() == NM_Client)
	{
		return false;
	}
	const UKomutaCampaignSubsystem* Campaign = GetGameInstance()->GetSubsystem<UKomutaCampaignSubsystem>();
	const FString MapPath = Campaign ? Campaign->GetMissionMapPath(MissionIndex) : FString();
	if (MapPath.IsEmpty())
	{
		UE_LOG(LogKomuta, Error, TEXT("Gorev %d icin harita bulunamadi."), MissionIndex);
		return false;
	}

	// Odadaki görev bilgisini güncelle (katılmak isteyenler görsün).
	if (IOnlineSessionPtr Sessions = GetSessions())
	{
		if (FOnlineSessionSettings* Settings = Sessions->GetSessionSettings(NAME_GameSession))
		{
			Settings->Set(MissionKey, MissionIndex, EOnlineDataAdvertisementType::ViaOnlineServiceAndPing);
			Sessions->UpdateSession(NAME_GameSession, *Settings, true);
		}
	}

	const FString Url = FString::Printf(TEXT("%s?Mission=%d?listen"), *MapPath, MissionIndex);
	return World->ServerTravel(Url, true);
}

void UKomutaSessionSubsystem::LeaveRoom()
{
	DestroyThen(EAfterDestroy::ReturnToMenu);
}

void UKomutaSessionSubsystem::DestroyThen(EAfterDestroy Next)
{
	IOnlineSessionPtr Sessions = GetSessions();
	AfterDestroy = Next;
	if (!Sessions.IsValid() || !Sessions->GetNamedSession(NAME_GameSession))
	{
		HandleDestroyComplete(NAME_GameSession, true);
		return;
	}
	Pending = EPendingOp::Destroy;
	DestroyHandle = Sessions->AddOnDestroySessionCompleteDelegate_Handle(
		FOnDestroySessionCompleteDelegate::CreateUObject(this, &ThisClass::HandleDestroyComplete));
	if (!Sessions->DestroySession(NAME_GameSession))
	{
		Sessions->ClearOnDestroySessionCompleteDelegate_Handle(DestroyHandle);
		HandleDestroyComplete(NAME_GameSession, false);
	}
}

void UKomutaSessionSubsystem::HandleDestroyComplete(FName SessionName, bool bWasSuccessful)
{
	if (IOnlineSessionPtr Sessions = GetSessions())
	{
		Sessions->ClearOnDestroySessionCompleteDelegate_Handle(DestroyHandle);
	}
	Pending = EPendingOp::None;
	const bool bWasInRoom = IsInRoom();
	ResetRoomState();
	if (bWasInRoom)
	{
		OnRoomLeft.Broadcast();
	}

	const EAfterDestroy Next = AfterDestroy;
	AfterDestroy = EAfterDestroy::Nothing;
	switch (Next)
	{
	case EAfterDestroy::Create:
		BeginCreate();
		break;
	case EAfterDestroy::Join:
		Pending = EPendingOp::FindForJoin;
		SearchForCode(CandidateCode);
		break;
	case EAfterDestroy::ReturnToMenu:
		UGameplayStatics::OpenLevel(GetGameInstance(), FName(*MainMenuMapPath));
		break;
	default:
		break;
	}
}

void UKomutaSessionSubsystem::ResetRoomState()
{
	CurrentRoomCode.Reset();
	bIsHost = false;
}

void UKomutaSessionSubsystem::HandleNetworkFailure(UWorld* World, UNetDriver* NetDriver, ENetworkFailure::Type FailureType, const FString& Error)
{
	UE_LOG(LogKomuta, Warning, TEXT("Ag hatasi: %s"), *Error);
	if (IsInRoom() && !bIsHost)
	{
		// Host oyundan çıktı veya bağlantı koptu: oturumu temizle, motor ana menüye döner.
		DestroyThen(EAfterDestroy::Nothing);
	}
}

void UKomutaSessionSubsystem::HandleTravelFailure(UWorld* World, ETravelFailure::Type FailureType, const FString& Error)
{
	UE_LOG(LogKomuta, Warning, TEXT("Gecis hatasi: %s"), *Error);
	if (IsInRoom() && !bIsHost)
	{
		DestroyThen(EAfterDestroy::Nothing);
	}
}
