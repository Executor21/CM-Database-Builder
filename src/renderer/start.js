// the last of the pages: everything is there, the program starts
(function () { "use strict"; const { APP, NX } = window; NX.redraw(); APP.start().catch(APP.fail); })();
