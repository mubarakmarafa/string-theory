// One artboard, one state machine, one draw surface. Generate the repetitive
// vertex bindings so changing the sampling budget takes a single edit.
import { writeFileSync } from "node:fs";
import { slots, knots } from "../src/budget.mjs";

let id = 10;
let fields = "",
  defaults = "";
function input(name, propertyKey, value = 0) {
  const key = ++id;
  fields += `<ViewModelPropertyNumber name="${name}" id="0:${key}"/>\n`;
  defaults += `<ViewModelInstanceNumber propertyValue="${value}" viewModelPropertyId="0:${key}"/>\n`;
  return `<DataBindContext sourcePathIds="0:4-0:${key}" propertyKey="${propertyKey}"/>`;
}
const paths = Array.from({ length: slots }, (_, i) => {
  const points = Array.from(
    { length: knots },
    (_, j) =>
      `<StraightVertex radius="12">${input("x" + i + "_" + j, 24, 200 + j * 10)}${input("y" + i + "_" + j, 25, 80 + 60 * i + 24 * Math.sin(j / 7))}</StraightVertex>`,
  ).join("\n");
  return `<Shape name="Mark ${i + 1}">
    ${input("alpha" + i, 18, 1)}
    <PointsPath isClosed="false" name="Spine">${points}</PointsPath>
    <Stroke cap="round" join="round" thickness="3">
      ${input("width" + i, 47, 3)}
      <SolidColor colorValue="FFFFFFFF"/>
    </Stroke>
  </Shape>`;
}).join("\n");
writeFileSync(
  new URL("scene.rml", import.meta.url),
  `<Rive version="1" kind="fragment">
<Artboard styleId="0:6" width="1200" height="800" name="Strand" id="0:2" viewModelId="0:4" viewModelInstanceId="0:5" defaultStateMachineId="0:3">
<LayoutComponentStyle id="0:6"/>
${paths}
<StateMachine name="Draw" id="0:3"><StateMachineLayer name="Base"><EntryState/><AnyState x="220"/><ExitState x="440"/></StateMachineLayer></StateMachine>
</Artboard>
<ViewModel name="Plan" id="0:4" defaultInstanceId="0:5">
${fields}
<ViewModelInstance exports="true" name="Default" id="0:5">${defaults}</ViewModelInstance>
</ViewModel>
</Rive>`,
);
