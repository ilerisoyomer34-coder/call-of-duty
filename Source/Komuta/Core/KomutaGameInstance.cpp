#include "Core/KomutaGameInstance.h"
#include "Komuta.h"
#include "GameFramework/GameUserSettings.h"
#include "HAL/IConsoleManager.h"
#include "Misc/ConfigCacheIni.h"
#include "RHI.h"

namespace
{
	const TCHAR* ConfigSection = TEXT("Komuta.Graphics");
}

void UKomutaGameInstance::Init()
{
	Super::Init();

	int32 Saved = -1;
	GConfig->GetInt(ConfigSection, TEXT("Preset"), Saved, GGameUserSettingsIni);

	if (Saved < 0 && !GIsEditor)
	{
		// İlk açılış: donanımı ölç, güçlü sistemlerde en yüksek kaliteyi seç.
		if (UGameUserSettings* Settings = UGameUserSettings::GetGameUserSettings())
		{
			Settings->RunHardwareBenchmark();
			Settings->ApplyHardwareBenchmarkResults();
			const int32 Level = Settings->GetOverallScalabilityLevel();
			Saved = Level >= 3 ? static_cast<int32>(EKomutaGraphicsPreset::Sinematik)
				: Level == 2 ? static_cast<int32>(EKomutaGraphicsPreset::Yuksek)
				: static_cast<int32>(EKomutaGraphicsPreset::Performans);
		}
	}
	if (Saved >= 0)
	{
		ApplyGraphicsPreset(static_cast<EKomutaGraphicsPreset>(FMath::Clamp(Saved, 0, 3)));
	}
}

void UKomutaGameInstance::SetCVar(const TCHAR* Name, int32 Value) const
{
	if (IConsoleVariable* CVar = IConsoleManager::Get().FindConsoleVariable(Name))
	{
		CVar->Set(Value, ECVF_SetByGameSetting);
	}
}

void UKomutaGameInstance::ApplyGraphicsPreset(EKomutaGraphicsPreset Preset)
{
	CurrentPreset = Preset;
	UGameUserSettings* Settings = UGameUserSettings::GetGameUserSettings();
	if (!Settings)
	{
		return;
	}

	const bool bHWRT = GRHISupportsRayTracing && Preset >= EKomutaGraphicsPreset::Ultra;
	switch (Preset)
	{
	case EKomutaGraphicsPreset::Performans: Settings->SetOverallScalabilityLevel(1); break;
	case EKomutaGraphicsPreset::Yuksek:     Settings->SetOverallScalabilityLevel(2); break;
	case EKomutaGraphicsPreset::Ultra:      Settings->SetOverallScalabilityLevel(3); break;
	case EKomutaGraphicsPreset::Sinematik:  Settings->SetOverallScalabilityLevel(4); break;
	}
	Settings->ApplySettings(false);

	SetCVar(TEXT("r.Lumen.HardwareRayTracing"), bHWRT ? 1 : 0);
	SetCVar(TEXT("r.Lumen.HardwareRayTracing.LightingMode"), Preset == EKomutaGraphicsPreset::Sinematik && bHWRT ? 2 : 0); // hit lighting
	SetCVar(TEXT("r.Shadow.Virtual.Enable"), Preset >= EKomutaGraphicsPreset::Yuksek ? 1 : 0);
	SetCVar(TEXT("r.Nanite.MaxPixelsPerEdge"), Preset == EKomutaGraphicsPreset::Sinematik ? 1 : 2);
	SetCVar(TEXT("r.VolumetricFog"), 1);
	SetCVar(TEXT("r.MotionBlurQuality"), Preset >= EKomutaGraphicsPreset::Ultra ? 4 : 2);

	GConfig->SetInt(ConfigSection, TEXT("Preset"), static_cast<int32>(Preset), GGameUserSettingsIni);
	GConfig->Flush(false, GGameUserSettingsIni);
	UE_LOG(LogKomuta, Log, TEXT("Grafik on ayari: %d (HWRT %s)"), static_cast<int32>(Preset), bHWRT ? TEXT("acik") : TEXT("kapali"));
}
