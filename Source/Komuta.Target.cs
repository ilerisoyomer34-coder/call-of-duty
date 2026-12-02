using UnrealBuildTool;

public class KomutaTarget : TargetRules
{
	public KomutaTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.V5;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		bUsesSteam = true;
		ExtraModuleNames.Add("Komuta");
	}
}
