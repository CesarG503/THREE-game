import { syncDoorBody } from '../../utils/Doors';

/** Returns new properties for a door setting without modifying the original. */
export function doorCharacters(properties: any, characters: boolean): any {
    if (!properties?.door || properties.door.characters === characters) return properties;
    return { ...properties, door: { ...properties.door, characters } };
}

/** Returns the changed properties of the leaf and its linked hinged pieces. */
export function doorMotion(leaf: any, pieces: any[], change: { delay?: number; reverse?: boolean }): { piece: any; properties: any }[] {
    const id = leaf?.userData?.uuid;
    if (!leaf?.userData?.logicProperties?.door || !id) return [];
    const result: { piece: any; properties: any }[] = [];
    for (const piece of new Set([leaf, ...pieces])) {
        const properties = piece?.userData?.logicProperties;
        const sequence = properties?.sequences?.[0];
        const waypoint = sequence?.waypoints?.[0];
        if (!sequence?.relative || !waypoint) continue;
        if (piece !== leaf && (!properties.hinge || !sequence.triggerSignals?.includes(id))) continue;
        const next = { ...waypoint };
        if (change.delay !== undefined && Number.isFinite(change.delay)) next.delay = Math.max(0.5, Math.min(30, change.delay));
        if (change.reverse && typeof waypoint.turn === 'number') next.turn = -waypoint.turn;
        if (next.delay === waypoint.delay && next.turn === waypoint.turn) continue;
        const waypoints = [...sequence.waypoints];
        waypoints[0] = next;
        const sequences = [...properties.sequences];
        sequences[0] = { ...sequence, waypoints };
        result.push({ piece, properties: { ...properties, sequences } });
    }
    return result;
}

/** The door that is selected, or the only one of the selected group: a door is a group with its leaf and its knobs. */
function doorIn(inspector: any): any {
    const { selectedObject: object, game } = inspector;
    if (!object?.userData?.isEditorGroupPivot) return object;
    const ids = new Set((game?.editorHierarchy?.getDescendants(object.userData.groupId) ?? []).map((node: any) => node.id));
    const doors = (game?.sceneManager?.scene?.children ?? []).filter((piece: any) => ids.has(piece.userData?.uuid) && piece.userData.logicProperties?.door);
    return doors.length === 1 ? doors[0] : null;
}

/** Rebuilds the section for the current selection using the inspector's controls. */
export function createDoorSection(inspector: any): void {
    inspector.doorSection?.remove();
    inspector.doorSection = null;
    const leaf = doorIn(inspector);
    const properties = leaf?.userData?.logicProperties;
    if (!properties?.door) return;
    const sequence = properties.sequences?.[0];
    const waypoint = sequence?.relative && sequence.waypoints?.[0];
    const applyMotion = (change: { delay?: number; reverse?: boolean }) => {
        const pieces: any[] = [];
        inspector.game?.sceneManager?.scene?.traverse((piece: any) => pieces.push(piece));
        const changes = doorMotion(leaf, pieces, change);
        inspector.game.objectEdits?.expect(changes.map(({ piece }) => piece));
        for (const { piece, properties } of changes) {
            piece.userData.logicProperties = properties;
            inspector.game.broadcastObjectUpdate(piece);
        }
    };
    inspector.doorSection = inspector.createSection('Puerta', (section: HTMLElement) => {
        const label = document.createElement('label');
        label.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:13px';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = !!properties.door.characters;
        checkbox.onchange = () => {
            const previous = leaf.userData.logicProperties;
            const next = doorCharacters(previous, checkbox.checked);
            if (next === previous) return;
            leaf.userData.logicProperties = next;
            syncDoorBody(leaf.userData.rigidBody, next);
            inspector.game.broadcastObjectUpdate(leaf);
        };
        label.append(checkbox, document.createTextNode('Los personajes pueden abrirla'));
        section.appendChild(label);
        const number = inspector.createNumberInput('Segundos que queda abierta', (value: number) => {
            const delay = Math.max(0.5, Math.min(30, value));
            number.input.value = String(delay);
            applyMotion({ delay });
        }, 0.5, 0.5);
        number.input.max = '30';
        number.input.value = String(waypoint?.delay ?? 0.5);
        number.input.disabled = !waypoint;
        number.container.style.marginTop = '8px';
        section.appendChild(number.container);
        const row = document.createElement('label');
        row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-top:8px';
        row.appendChild(document.createTextNode('Abre hacia'));
        const select = document.createElement('select');
        select.style.cssText = 'background:#222;color:white;border:1px solid #555;border-radius:4px;padding:5px';
        select.add(new Option('Un lado', 'positive'));
        select.add(new Option('El otro lado', 'negative'));
        select.value = waypoint?.turn < 0 ? 'negative' : 'positive';
        select.disabled = !waypoint || !waypoint.turn;
        select.onchange = () => {
            const current = leaf.userData.logicProperties?.sequences?.[0]?.waypoints?.[0]?.turn;
            if (typeof current === 'number' && current !== 0 && (current < 0) !== (select.value === 'negative')) {
                applyMotion({ reverse: true });
                // Seeing it open says more than a name for each side.
                inspector.game.emitSignal?.(leaf.userData.uuid);
            }
        };
        row.appendChild(select);
        section.appendChild(row);
    });
    // What makes it a door goes before what any piece has.
    inspector.content.prepend(inspector.doorSection);
}
