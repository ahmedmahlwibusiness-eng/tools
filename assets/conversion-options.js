/* Read the PDF→Excel locale options at export time; no effect on other pages. */
(function (g) {
  "use strict";
  if (!g.XL || typeof g.XL.save !== "function") return;
  var originalSave = g.XL.save;
  g.XL.save = function (sheets, options) {
    var result = Object.assign({}, options || {});
    var root = document.querySelector("[data-xc-options]");
    if (root) {
      var numbers = root.querySelector(".xc-number-format");
      var dates = root.querySelector(".xc-date-order");
      result.numberFormat = numbers ? numbers.value : "auto";
      result.dateOrder = dates ? dates.value : "auto";
      result.conversionReview = true;
    }
    return originalSave.call(g.XL, sheets, result);
  };
})(window);
