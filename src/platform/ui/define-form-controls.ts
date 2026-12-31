import { defineCustomElement as defineCheckbox } from "@quanttrinh/qui/qui-checkbox";
import { defineCustomElement as defineDatePicker } from "@quanttrinh/qui/qui-date-picker";
import { defineCustomElement as defineInput } from "@quanttrinh/qui/qui-input";
import { defineCustomElement as defineNumberInput } from "@quanttrinh/qui/qui-number-input";
import { defineCustomElement as defineRadioGroup } from "@quanttrinh/qui/qui-radio-group";
import { defineCustomElement as defineSelect } from "@quanttrinh/qui/qui-select";
import { defineCustomElement as defineTextarea } from "@quanttrinh/qui/qui-textarea";
import { defineCustomElement as defineTimePicker } from "@quanttrinh/qui/qui-time-picker";

// Preact can only set properties, such as a starting value, on controls that are already defined.
defineCheckbox();
defineDatePicker();
defineInput();
defineNumberInput();
defineRadioGroup();
defineSelect();
defineTextarea();
defineTimePicker();
