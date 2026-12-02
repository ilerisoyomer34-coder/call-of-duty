using UnrealBuildTool;

public class Komuta : ModuleRules
{
	public Komuta(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PublicIncludePaths.Add(ModuleDirectory);

		PublicDependencyModuleNames.AddRange(new string[]
		{
			"Core", "CoreUObject", "Engine", "InputCore", "EnhancedInput", "ApplicationCore",
			"AIModule", "NavigationSystem", "GameplayTasks",
			"UMG", "Slate", "SlateCore",
			"OnlineSubsystem", "OnlineSubsystemUtils", "NetCore",
			"Json", "JsonUtilities", "Niagara", "RHI"
		});

		DynamicallyLoadedModuleNames.AddRange(new string[] { "OnlineSubsystemSteam", "OnlineSubsystemNull" });
	}
}
