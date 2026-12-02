#pragma once

#include "CoreMinimal.h"
#include "GameFramework/PlayerController.h"
#include "KomutaPlayerController.generated.h"

class UUserWidget;

UCLASS()
class KOMUTA_API AKomutaPlayerController : public APlayerController
{
	GENERATED_BODY()

public:
	virtual void BeginPlay() override;

	/** Görev bittiğinde her oyuncunun kendi kampanya kaydına işlenir. */
	UFUNCTION(Client, Reliable)
	void ClientMissionCompleted(int32 MissionIndex, bool bSpecial);

	UFUNCTION(Client, Reliable)
	void ClientMissionFailed(int32 MissionIndex);

	/** Lobide host'un bölüm seçimi (sadece host çağırabilir). */
	UFUNCTION(Server, Reliable, BlueprintCallable, Category = "Komuta|Lobi")
	void ServerSelectMission(int32 MissionIndex);

	UFUNCTION(Server, Reliable, BlueprintCallable, Category = "Komuta|Lobi")
	void ServerStartSelectedMission();

	/** Blueprint'te sonuç ekranı göstermek için. */
	UFUNCTION(BlueprintImplementableEvent, Category = "Komuta")
	void OnMissionResult(bool bSuccess, int32 MissionIndex, bool bSpecial);

	/** Bu haritada açılacak arayüz (lobide WBP_Room, görevde WBP_HUD). */
	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category = "Komuta|UI")
	TSubclassOf<UUserWidget> ScreenWidgetClass;

	UPROPERTY(BlueprintReadOnly, Category = "Komuta|UI")
	TObjectPtr<UUserWidget> ScreenWidget;

private:
	bool IsHostController() const;
};
