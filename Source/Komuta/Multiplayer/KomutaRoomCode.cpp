#include "Multiplayer/KomutaRoomCode.h"
#include "HAL/PlatformApplicationMisc.h"
#include "Math/RandomStream.h"
#include "Misc/Guid.h"

FString UKomutaRoomCode::GenerateRoomCode()
{
	// GUID + CPU sayacı + zaman: iki oyuncunun aynı anda aynı kodu alması pratikte imkânsız;
	// yine de Session Subsystem oluşturmadan önce kodun boşta olduğunu kontrol eder.
	const uint32 Seed = GetTypeHash(FGuid::NewGuid()) ^ FPlatformTime::Cycles() ^ static_cast<uint32>(FDateTime::UtcNow().GetTicks());
	FRandomStream Stream(static_cast<int32>(Seed));
	return FString::Printf(TEXT("%06d"), Stream.RandRange(0, 999999));
}

bool UKomutaRoomCode::NormalizeRoomCode(const FString& Input, FString& OutCode)
{
	OutCode.Reset();
	for (const TCHAR C : Input)
	{
		if (FChar::IsDigit(C))
		{
			OutCode.AppendChar(C);
		}
		else if (!FChar::IsWhitespace(C) && C != TEXT('-'))
		{
			OutCode.Reset();
			return false;
		}
	}
	return OutCode.Len() == CodeLength;
}

FString UKomutaRoomCode::FormatForDisplay(const FString& Code)
{
	return Code.Len() == CodeLength ? Code.Left(3) + TEXT(" ") + Code.Right(3) : Code;
}

void UKomutaRoomCode::CopyToClipboard(const FString& Code)
{
	FPlatformApplicationMisc::ClipboardCopy(*Code);
}
