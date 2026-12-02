import CloudCompiler from '../serial/CloudCompiler';
import WebFlasher from '../serial/WebFlasher';
import { useSerial } from '../../contexts/serial-api';

export default function LabPracticeActions({ code, labId, classId = undefined, lessonId = undefined, configuredBoard = '' }) {
  const { clearLines } = useSerial();

  return (
    <>
      <CloudCompiler code={code} labId={labId} classId={classId} lessonId={lessonId} configuredBoard={configuredBoard} inline showIcon={false} buttonClassName="btn-outline" />
      <WebFlasher code={code} labId={labId} inline showIcon={false} buttonClassName="btn-outline" label="Nạp code" />
      {/* The connect button and the USB state both live in the device bar above (TelemetryControls). */}
      <button type="button" className="btn btn-sm btn-outline" onClick={clearLines} title="Xóa nội dung Serial Monitor">Xóa log</button>
    </>
  );
}
