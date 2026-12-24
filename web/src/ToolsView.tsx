import type { ToolId } from "./offline/catalog";
import Calculator from "./tools/Calculator";
import Converter from "./tools/Converter";
import Morse from "./tools/Morse";
import Notes from "./tools/Notes";
import Phonetic from "./tools/Phonetic";
import Timer from "./tools/Timer";
import Water from "./tools/Water";

export default function ToolsView({ id }: { id: ToolId }) {
  if (id === "calculator") return <Calculator />;
  if (id === "converter") return <Converter />;
  if (id === "water") return <Water />;
  if (id === "timer") return <Timer />;
  if (id === "notes") return <Notes />;
  if (id === "morse") return <Morse />;
  return <Phonetic />;
}
