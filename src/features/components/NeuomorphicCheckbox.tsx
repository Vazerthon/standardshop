import React from "react";
import {
  Checkbox,
  CheckboxRoot,
  CheckboxControl,
  CheckboxIndicator,
  CheckboxLabel,
  type CheckboxRootProps,
} from "@chakra-ui/react";

interface NeuomorphicCheckboxProps extends CheckboxRootProps {
  /** Read out by screen readers, as there is no visible label */
  label: string;
}

const NeuomorphicCheckbox: React.FC<NeuomorphicCheckboxProps> = ({
  children,
  label,
  ...props
}) => {
  return (
    <CheckboxRoot
      borderRadius="lg"
      transition="transitions.default"
      boxShadow="neuomorphic"
      _hover={{
        boxShadow: "neuomorphicHover",
        transform: "translateY(-1px)",
      }}
      _checked={{
        boxShadow: "neuomorphicInset",
        transform: "translateY(0px)",
        border: "1px solid",
        borderColor: "accent.primary",
        borderRadius: "none",
      }}
      {...props}
    >
      {/* Outside the control, which is hidden from screen readers */}
      <Checkbox.HiddenInput aria-label={label} />
      <CheckboxControl>
        <CheckboxIndicator />
      </CheckboxControl>
      {children && <CheckboxLabel>{children}</CheckboxLabel>}
    </CheckboxRoot>
  );
};

export default NeuomorphicCheckbox;
