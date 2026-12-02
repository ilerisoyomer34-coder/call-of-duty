#pragma once

#include "CoreMinimal.h"
#include "GameFramework/SaveGame.h"
#include "KomutaSaveGame.generated.h"

UCLASS()
class KOMUTA_API UKomutaSaveGame : public USaveGame
{
	GENERATED_BODY()

public:
	UPROPERTY() TArray<int32> CompletedMissions;
};
