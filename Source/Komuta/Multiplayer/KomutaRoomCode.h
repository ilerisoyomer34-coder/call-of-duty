#pragma once

#include "CoreMinimal.h"
#include "Kismet/BlueprintFunctionLibrary.h"
#include "KomutaRoomCode.generated.h"

/** 6 haneli oda kodu yardımcıları. */
UCLASS()
class KOMUTA_API UKomutaRoomCode : public UBlueprintFunctionLibrary
{
	GENERATED_BODY()

public:
	static constexpr int32 CodeLength = 6;

	/** Rastgele 6 haneli kod üretir, ör. "482913" (baştaki sıfırlar korunur: "045120"). */
	UFUNCTION(BlueprintCallable, Category = "Komuta|Oda")
	static FString GenerateRoomCode();

	/** Kullanıcının yazdığı kodu temizler ("482 913", "482-913" -> "482913"). Geçersizse false. */
	UFUNCTION(BlueprintPure, Category = "Komuta|Oda")
	static bool NormalizeRoomCode(const FString& Input, FString& OutCode);

	/** "482913" -> "482 913" (ekranda okunaklı gösterim). */
	UFUNCTION(BlueprintPure, Category = "Komuta|Oda")
	static FString FormatForDisplay(const FString& Code);

	/** Kodu panoya kopyalar (arkadaşına göndermek için). */
	UFUNCTION(BlueprintCallable, Category = "Komuta|Oda")
	static void CopyToClipboard(const FString& Code);
};
