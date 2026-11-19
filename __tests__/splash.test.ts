import * as fs from "fs";
import * as path from "path";

describe("SmagBusinessSplash & Startup Flow", () => {
  const splashPath = path.resolve(__dirname, "..", "src", "components", "SmagBusinessSplash.tsx");
  const indexPath = path.resolve(__dirname, "..", "app", "index.tsx");
  const layoutPath = path.resolve(__dirname, "..", "app", "_layout.tsx");

  it("creates SmagBusinessSplash with proper business branding, animations, and no version text", () => {
    expect(fs.existsSync(splashPath)).toBe(true);
    const content = fs.readFileSync(splashPath, "utf8");

    // Brand elements
    expect(content).toContain("SMAG_logo_transparent.png");
    expect(content).toContain("BUSINESS & LOGISTICS");
    expect(content).toContain("Kitchens • Drivers • Fleet Operations");
    expect(content).toContain("#1a0d06"); // Dark obsidian theme
    expect(content).toContain("#ff7941"); // Terracotta accent

    // Animations & timing
    expect(content).toContain("Animated.spring");
    expect(content).toContain("pulseLoop");
    expect(content).toContain("progressAnim");
    expect(content).toContain("triggerDismiss");

    // Must NOT contain version label
    expect(content).not.toContain("Ver 1.0");
    expect(content).not.toContain("versionText");

    // Accessibility hooks
    expect(content).toContain('accessibilityLabel="Skip to login"');
    expect(content).toContain('testID="smag-business-splash-container"');
  });

  it("mounts SmagBusinessSplash in app/index.tsx for startup presentation", () => {
    expect(fs.existsSync(indexPath)).toBe(true);
    const indexContent = fs.readFileSync(indexPath, "utf8");

    expect(indexContent).toContain("SmagBusinessSplash");
    expect(indexContent).toContain("handleFinish");
    expect(indexContent).toContain('router.replace("/(auth)/login")');
  });

  it("coordinates auth layout without interrupting the index splash screen", () => {
    expect(fs.existsSync(layoutPath)).toBe(true);
    const layoutContent = fs.readFileSync(layoutPath, "utf8");

    expect(layoutContent).toContain('segList[0] === "index"');
    expect(layoutContent).toContain("<SmagBusinessSplash disableAutoDismiss={true} />");
  });
});
