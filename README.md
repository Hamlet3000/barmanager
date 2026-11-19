# cocktails


Filter können direkt beim Aufruf gesetzt werden:

z.B.
http://127.0.0.1/cocktails/?availability=complete

Weitere Filter lassen sich ebenfalls vorbelegen, zum Beispiel:

http://127.0.0.1/cocktails/?availability=complete&category=3
category=3 steht in der Datenbank für Classic. 
Mehrere Werte können kommasepariert angegeben werden, etwa category=3,6. 
Die verfügbaren Parameter sind availability, rating, category, taste, alcohol und consistency; ihre Werte entsprechen den Checkbox-Werten in index.html.
