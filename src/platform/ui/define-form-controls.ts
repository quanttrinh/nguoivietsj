// @boundary client
import { defineCustomElement as defineCheckbox } from "@quanttrinh/qui/qui-checkbox";
import { defineCustomElement as defineInput } from "@quanttrinh/qui/qui-input";
import { defineCustomElement as defineNumberInput } from "@quanttrinh/qui/qui-number-input";
import { defineCustomElement as defineRadioGroup } from "@quanttrinh/qui/qui-radio-group";
import { defineCustomElement as defineSelect } from "@quanttrinh/qui/qui-select";
import { defineCustomElement as defineTextarea } from "@quanttrinh/qui/qui-textarea";

// Preact can only set properties, such as a starting value, on controls that are already defined.
defineCheckbox();
defineInput();
defineNumberInput();
defineRadioGroup();
defineSelect();
defineTextarea();
