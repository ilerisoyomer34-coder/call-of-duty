#include "Core/KomutaTypes.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/Controller.h"

uint8 KomutaTeams::GetTeamOf(const AActor* Actor)
{
	if (!Actor)
	{
		return FGenericTeamId::NoTeam.GetId();
	}
	if (const IGenericTeamAgentInterface* Agent = Cast<const IGenericTeamAgentInterface>(Actor))
	{
		return Agent->GetGenericTeamId().GetId();
	}
	if (const AController* C = Cast<AController>(Actor))
	{
		return GetTeamOf(C->GetPawn());
	}
	if (const APawn* P = Actor->GetInstigator())
	{
		if (P != Actor)
		{
			return GetTeamOf(P);
		}
	}
	return FGenericTeamId::NoTeam.GetId();
}

bool KomutaTeams::AreHostile(const AActor* A, const AActor* B)
{
	const uint8 TA = GetTeamOf(A);
	const uint8 TB = GetTeamOf(B);
	return TA != FGenericTeamId::NoTeam.GetId() && TB != FGenericTeamId::NoTeam.GetId() && TA != TB;
}
