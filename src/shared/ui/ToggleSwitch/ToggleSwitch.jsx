import styles from './ToggleSwitch.module.css';

export default function ToggleSwitch({ checked, onChange, labelLeft, labelRight, accessibleLabel, leftName, rightName }) {
  return (
    <div className={styles.options} data-checked={checked} role="group" aria-label={accessibleLabel}>
      <span className={styles.knob} aria-hidden="true" />
      <button type="button" aria-label={leftName} aria-pressed={!checked} disabled={!checked} onClick={() => onChange(false)}>
        {labelLeft}
      </button>
      <button type="button" aria-label={rightName} aria-pressed={checked} disabled={checked} onClick={() => onChange(true)}>
        {labelRight}
      </button>
    </div>
  );
}
