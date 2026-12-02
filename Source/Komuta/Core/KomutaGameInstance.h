#pragma once

#include "CoreMinimal.h"
#include "Engine/GameInstance.h"
#include "Core/KomutaTypes.h"
#include "KomutaGameInstance.generated.h"

UCLASS()
class KOMUTA_API UKomutaGameInstance : public UGameInstance
{
	GENERATED_BODY()

public:
	virtual void Init() override;

	/**
	 * Grafik ön ayarı:
	 *  Performans -> Orta ölçeklenebilirlik, Lumen yazılım modu
	 *  Yuksek     -> Yüksek
	 *  Ultra      -> Epic + donanımsal ışın izleme (Lumen HWRT)
	 *  Sinematik  -> Cinematic + HWRT + yüksek kaliteli Lumen yansımaları
	 */
	UFUNCTION(BlueprintCallable, Category = "Komuta|Grafik")
	void ApplyGraphicsPreset(EKomutaGraphicsPreset Preset);

	UFUNCTION(BlueprintPure, Category = "Komuta|Grafik")
	EKomutaGraphicsPreset GetGraphicsPreset() const { return CurrentPreset; }

private:
	void SetCVar(const TCHAR* Name, int32 Value) const;

	EKomutaGraphicsPreset CurrentPreset = EKomutaGraphicsPreset::Ultra;
};
