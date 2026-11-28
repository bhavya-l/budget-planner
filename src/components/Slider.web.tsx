import NativeSlider from '@react-native-community/slider';
import type { ComponentProps } from 'react';

/** Keep browser page panning from competing with the slider's drag responder. */
export default function Slider(props: ComponentProps<typeof NativeSlider>) {
  return (
    <div style={{ touchAction: props.disabled ? 'auto' : 'none', minWidth: 0 }}>
      <NativeSlider {...props} />
    </div>
  );
}
