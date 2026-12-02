using UnrealBuildTool;

public class KomutaEditorTarget : TargetRules
{
	public KomutaEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.V5;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("Komuta");
	}
}
