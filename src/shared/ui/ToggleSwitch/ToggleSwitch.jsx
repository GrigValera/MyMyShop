import styles from './ToggleSwitch.module.css';

const ToggleSwitch = ({ checked, onChange, labelLeft, labelRight, accessibleLabel }) => {
  return (
    <label className={styles.switch}>
      <input
        type="checkbox"
        aria-label={accessibleLabel}
        checked={checked}
        onChange={onChange}
        className={styles.input}
      />
      <span className={styles.slider}>
        <span className={`${styles.label} ${!checked ? styles.active : ''}`}>
          {labelLeft}
        </span>
        <span className={`${styles.label} ${checked ? styles.active : ''}`}>
          {labelRight}
        </span>
        <span className={styles.knob}></span>
      </span>
    </label>
  );
};

export default ToggleSwitch;