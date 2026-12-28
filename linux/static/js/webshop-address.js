/*
 * Webshop address forms (address book and checkout).
 *
 * Only a convenience layer: the server applies the same rules without it.
 *  - hides the company fields for a private person and marks what is required;
 *  - checkout: shows only the sections that matter for the chosen shipping
 *    method and for the "billing address is the same" box;
 *  - copies an address between the shipping and the billing section.
 *
 * The address fields carry data-address-field="<name>", matching the JSON keys
 * of PostalAddress (internal/webshop/addresses.go).
 */
(function () {
    'use strict';

    function all(root, selector) {
        return Array.prototype.slice.call(root.querySelectorAll(selector));
    }

    function toggle(element, visible) {
        if (element) { element.classList.toggle('d-none', !visible); }
    }

    function field(block, name) {
        return block.querySelector('[data-address-field="' + name + '"]');
    }

    function isCompany(block) {
        var checked = block.querySelector('[data-customer-type]:checked');
        return !!checked && checked.value === 'company';
    }

    // Updates one block of address fields. active: whether it will be used.
    function refreshFields(block, active, shipping, billing) {
        var company = isCompany(block);
        var country = field(block, 'country');
        var option = country.options[country.selectedIndex];
        var hungarian = country.value === 'HU';
        var eu = !!option && option.getAttribute('data-eu') === '1';

        all(block, '[data-company-only]').forEach(function (el) { toggle(el, company); });
        var label = block.querySelector('[data-name-label]');
        if (label) {
            label.textContent = !company ? 'Név'
                : (shipping ? 'Átvevő vagy kapcsolattartó neve' : 'Kapcsolattartó neve (nem kötelező)');
        }

        var required = {
            name: !company || shipping,
            company_name: company,
            tax_number: company && billing && (hungarian || !eu),
            eu_tax_number: company && billing && eu && !hungarian,
            postal_code: true,
            city: true,
            street: true,
            phone: shipping
        };
        Object.keys(required).forEach(function (name) {
            var input = field(block, name);
            if (input) { input.required = active && required[name]; }
        });
    }

    function initAddressBook(form) {
        var block = form.querySelector('[data-address-fields]');
        function refresh() {
            var shipping = form.elements.use_shipping.checked;
            var billing = form.elements.use_billing.checked;
            refreshFields(block, true, shipping, billing);
            form.elements.default_shipping.disabled = !shipping;
            form.elements.default_billing.disabled = !billing;
        }
        form.addEventListener('change', refresh);
        refresh();
    }

    function initCheckout(form) {
        var method = form.elements.shipping_method_id;
        var same = form.elements.billing_same;
        var sections = {};
        all(form, '[data-address-section]').forEach(function (root) {
            sections[root.getAttribute('data-address-section')] = {
                root: root,
                choice: root.querySelector('[data-address-choice]'),
                newAddress: root.querySelector('[data-new-address]'),
                block: root.querySelector('[data-address-fields]'),
                copy: root.querySelector('[data-copy-from]')
            };
        });
        var shipping = sections.shipping_;
        var billing = sections.billing_;

        function refresh() {
            // Digital content has no choice of shipping, only a hidden field.
            var option = method.options ? method.options[method.selectedIndex] : method;
            var pickup = !!option && option.getAttribute('data-pickup') === '1';
            var total = form.querySelector('[data-order-total]');
            toggle(total, !!option && option.value !== '');
            total.querySelector('[data-order-fee]').textContent = option ? option.getAttribute('data-fee') || '' : '';
            total.querySelector('[data-order-sum]').textContent = option ? option.getAttribute('data-total') || '' : '';
            var separate = pickup || !same.checked;
            var newBilling = billing.choice.value === 'new';

            if (shipping) {
                var newShipping = shipping.choice.value === 'new';
                toggle(shipping.root, !pickup);
                toggle(form.querySelector('[data-billing-same]'), !pickup);
                toggle(shipping.newAddress, newShipping);
                toggle(shipping.copy, !pickup && separate);
                refreshFields(shipping.block, !pickup && newShipping, true, !separate);
            }
            toggle(billing.root, separate);
            toggle(billing.newAddress, newBilling);
            toggle(billing.copy, !pickup && separate);
            refreshFields(billing.block, separate && newBilling, false, true);
        }

        // The address currently chosen or typed in a section.
        function read(section) {
            if (section.choice.value !== 'new') {
                var option = section.choice.options[section.choice.selectedIndex];
                return JSON.parse(option.getAttribute('data-address'));
            }
            var address = { customer_type: isCompany(section.block) ? 'company' : 'person' };
            all(section.block, '[data-address-field]').forEach(function (input) {
                address[input.getAttribute('data-address-field')] = input.value;
            });
            return address;
        }

        function write(section, address) {
            section.choice.value = 'new';
            all(section.block, '[data-customer-type]').forEach(function (radio) {
                radio.checked = radio.value === address.customer_type;
            });
            // Fields the source does not have (phone, note) keep their value.
            all(section.block, '[data-address-field]').forEach(function (input) {
                var value = address[input.getAttribute('data-address-field')];
                if (value !== undefined && (value !== '' || !/^(phone|note)$/.test(input.getAttribute('data-address-field')))) {
                    input.value = value;
                }
                input.classList.remove('is-invalid');
            });
        }

        all(form, '[data-copy-from]').forEach(function (button) {
            button.addEventListener('click', function () {
                var target = sections[button.getAttribute('data-copy-to')];
                write(target, read(sections[button.getAttribute('data-copy-from')]));
                refresh();
                var first = field(target.block, isCompany(target.block) ? 'company_name' : 'name');
                if (first) { first.focus(); }
            });
        });
        form.addEventListener('change', refresh);
        refresh();
    }

    function init() {
        all(document, '[data-address-book-form]').forEach(initAddressBook);
        all(document, '[data-checkout-form]').forEach(initCheckout);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
