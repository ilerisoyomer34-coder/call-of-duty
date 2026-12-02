#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "Interfaces/OnlineSessionInterface.h"
#include "OnlineSessionSettings.h"
#include "Engine/EngineBaseTypes.h"
#include "KomutaSessionSubsystem.generated.h"

class UNetDriver;

UENUM(BlueprintType)
enum class EKomutaRoomResult : uint8
{
	Success,
	NoOnlineSubsystem,
	InvalidCode,
	RoomNotFound,
	RoomFull,
	CreateFailed,
	JoinFailed
};

DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FKomutaRoomCreatedSignature, EKomutaRoomResult, Result, const FString&, RoomCode);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FKomutaRoomJoinedSignature, EKomutaRoomResult, Result, const FString&, RoomCode);
DECLARE_DYNAMIC_MULTICAST_DELEGATE(FKomutaRoomLeftSignature);

/**
 * Oda (oturum) yönetimi.
 *
 *  Host:   CreateRoom()  -> 6 haneli kod üretilir, oturum bu kodla yayınlanır,
 *                           lobi haritası "listen server" olarak açılır, kod ekranda görünür.
 *  Arkadaş: JoinRoomByCode("482913") -> ROOMCODE ayarı bu koda eşit oturum aranır,
 *                           bulunursa katılır ve host'un lobisine bağlanır.
 *  Host:   StartMission(N) -> herkes birlikte N. bölüme geçer (seamless travel).
 *
 * Steam (internet) ve Null (LAN) çevrimiçi alt sistemleriyle çalışır.
 */
UCLASS()
class KOMUTA_API UKomutaSessionSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	static const FName RoomCodeKey;
	static const FName MissionKey;

	virtual void Initialize(FSubsystemCollectionBase& Collection) override;
	virtual void Deinitialize() override;

	/** Yeni oda kurar. Sonuç OnRoomCreated ile gelir. */
	UFUNCTION(BlueprintCallable, Category = "Komuta|Oda")
	void CreateRoom(int32 MaxPlayers = 4);

	/** Arkadaşının verdiği 6 haneli kodla odaya katılır. Sonuç OnRoomJoined ile gelir. */
	UFUNCTION(BlueprintCallable, Category = "Komuta|Oda")
	void JoinRoomByCode(const FString& Code);

	/** Odadan çıkar ve ana menüye döner (host çıkarsa oda kapanır). */
	UFUNCTION(BlueprintCallable, Category = "Komuta|Oda")
	void LeaveRoom();

	/** Sadece host: odadaki herkesi seçilen bölüme götürür. */
	UFUNCTION(BlueprintCallable, Category = "Komuta|Oda")
	bool StartMission(int32 MissionIndex);

	UFUNCTION(BlueprintPure, Category = "Komuta|Oda")
	FString GetRoomCode() const { return CurrentRoomCode; }

	UFUNCTION(BlueprintPure, Category = "Komuta|Oda")
	bool IsHost() const { return bIsHost; }

	UFUNCTION(BlueprintPure, Category = "Komuta|Oda")
	bool IsInRoom() const { return !CurrentRoomCode.IsEmpty(); }

	UFUNCTION(BlueprintPure, Category = "Komuta|Oda")
	bool IsBusy() const { return Pending != EPendingOp::None; }

	UPROPERTY(BlueprintAssignable) FKomutaRoomCreatedSignature OnRoomCreated;
	UPROPERTY(BlueprintAssignable) FKomutaRoomJoinedSignature OnRoomJoined;
	UPROPERTY(BlueprintAssignable) FKomutaRoomLeftSignature OnRoomLeft;

	/** Oda kurulunca açılan lobi haritası. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Komuta|Oda")
	FString LobbyMapPath = TEXT("/Game/Komuta/Maps/M_Lobby");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Komuta|Oda")
	FString MainMenuMapPath = TEXT("/Game/Komuta/Maps/M_MainMenu");

private:
	enum class EPendingOp : uint8 { None, CheckCodeFree, Create, FindForJoin, Join, Destroy };
	enum class EAfterDestroy : uint8 { Nothing, Create, Join, ReturnToMenu };

	IOnlineSessionPtr GetSessions() const;
	FUniqueNetIdPtr GetLocalUserId() const;
	bool IsLan() const;

	void BeginCreate();
	void SearchForCode(const FString& Code);
	void CreateSessionWithCode(const FString& Code);
	void DestroyThen(EAfterDestroy Next);
	void ResetRoomState();

	void HandleCreateComplete(FName SessionName, bool bWasSuccessful);
	void HandleFindComplete(bool bWasSuccessful);
	void HandleJoinComplete(FName SessionName, EOnJoinSessionCompleteResult::Type Result);
	void HandleDestroyComplete(FName SessionName, bool bWasSuccessful);
	void HandleNetworkFailure(UWorld* World, UNetDriver* NetDriver, ENetworkFailure::Type FailureType, const FString& Error);
	void HandleTravelFailure(UWorld* World, ETravelFailure::Type FailureType, const FString& Error);

	const FOnlineSessionSearchResult* FindResultWithCode(const FString& Code) const;

	TSharedPtr<FOnlineSessionSearch> SessionSearch;
	FDelegateHandle CreateHandle, FindHandle, JoinHandle, DestroyHandle, NetFailHandle, TravelFailHandle;

	EPendingOp Pending = EPendingOp::None;
	EAfterDestroy AfterDestroy = EAfterDestroy::Nothing;
	FString CandidateCode;
	FString CurrentRoomCode;
	int32 PendingMaxPlayers = 4;
	int32 CodeAttempts = 0;
	bool bIsHost = false;
};
