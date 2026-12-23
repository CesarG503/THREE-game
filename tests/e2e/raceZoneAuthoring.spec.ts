import { test, expect } from "@playwright/test";

test("interactive collision can author ordered race nodes without disturbing other logic", async ({ page }) => {
	await page.route("**/race-zone-ui-test", route => route.fulfill({
		contentType: "text/html",
		body: '<main id="inspector"></main>',
	}));
	await page.goto("/race-zone-ui-test");
	await page.evaluate(async () => {
		const { InteractiveCollisionLogic } = await import("/src/client/ui/logic_items/InteractiveCollisionLogic.ts");
		const logic = new InteractiveCollisionLogic({}, {});
		const props: Record<string, unknown> = { name: "Salida", triggerOnEnter: true };
		const container = document.querySelector("#inspector")!;
		const render = () => { container.replaceChildren(); logic.render(container, props, (key: string, value: unknown) => { props[key] = value; render(); }); };
		(window as any).raceProps = props;
		render();
	});

	const toggle = page.getByRole("checkbox", { name: "Usar como nodo de carrera" });
	await expect(toggle).not.toBeChecked();
	await toggle.check();
	await expect(page.getByRole("textbox", { name: "ID compartido de carrera" })).toHaveValue("carrera-1");
	await page.getByRole("combobox", { name: "Función del nodo de carrera" }).selectOption("checkpoint");
	const order = page.locator("#inspector input[type=number]").last();
	await expect(order).toHaveValue("0");
	await order.fill("2");
	await order.press("Tab");
	await expect.poll(() => page.evaluate(() => (window as any).raceProps.race)).toMatchObject({ id: "carrera-1", role: "checkpoint", index: 2 });

	await page.getByRole("combobox", { name: "Función del nodo de carrera" }).selectOption("finish");
	await expect.poll(() => page.evaluate(() => (window as any).raceProps.race)).toEqual({ id: "carrera-1", role: "finish" });
	await page.getByRole("combobox", { name: "Función del nodo de carrera" }).selectOption("start");
	const countdown = page.locator("#inspector input[type=number]").last();
	await expect(countdown).toHaveValue("3");
	await countdown.fill("8");
	await countdown.press("Tab");
	await expect.poll(() => page.evaluate(() => (window as any).raceProps.race)).toEqual({ id: "carrera-1", role: "start", countdownSeconds: 8 });

	await expect.poll(() => page.evaluate(() => (window as any).raceProps.triggerOnEnter)).toBe(true);
	await page.getByRole("checkbox", { name: "Usar como nodo de carrera" }).uncheck();
	await expect.poll(() => page.evaluate(() => (window as any).raceProps.race)).toBeUndefined();
	await expect(page.locator("#inspector input[type=checkbox]").nth(3)).toBeChecked();
});
